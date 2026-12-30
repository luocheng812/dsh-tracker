/** Durable ticket store: serialized JSON state, CRUD and history helpers. */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { stateDir } from './governance.ts'
import { PlatformError } from '../platforms/errors.ts'
import { TICKET_TRIGGERS, safeBaseRef, ticketPolicy, validTicketProject } from '../domain/ticket-policy.ts'
import { dirWithinScanRoots } from './localgit.ts'
import { PLATFORM_IDS } from '../../shared/platforms-meta.ts'
import { normalizeTicketExecution } from '../domain/execution.ts'
import { anydevResolve, type AnydevResolveResult } from './anydev-link.ts'

export interface TicketHistoryEntry {
  at: string
  state: string
  note: string
}

export interface TicketWorktree {
  path: string
  branch: string
  baseBranch?: string
  baseSha?: string
  baseSource?: string
  baseFetched?: boolean
  repoDir?: string
  [key: string]: any
}

/** A durable ticket row. Known fields are typed; unknown/legacy fields are preserved as-is. */
export interface Ticket {
  id: string
  trigger: string
  triggerKey: string
  platform: string
  project: string
  number: string | null
  title: string
  instruction: string
  issueUrl: string
  instructionSource?: string
  dir?: string
  /** Optional explicit worktree start ref (e.g. origin/main); validated by safeBaseRef. */
  baseRef?: string | null
  author: string
  dryRun: boolean
  requiresApproval: boolean
  approved: boolean
  state: string
  attempts: number
  createdAt: string
  updatedAt: string
  history: TicketHistoryEntry[]
  /** Append-only semantic event stream (bounded); history stays for legacy UI/human notes. */
  events?: TicketEvent[]
  /** Live worker lease while a run is in flight. */
  lease?: { instanceId: string; pid: number; startedAt: string; heartbeatAt: string } | null
  /** Iteration rounds (rework / retries that carried context forward). */
  rounds?: TicketRound[]
  /** Parent requirement/epic id (intent layer). */
  parent?: string
  /** Scheduling priority: 1 (highest) .. 5 (lowest), default 3. */
  priority?: number
  /** Number of automatic rework rounds the orchestrator has queued for this ticket (survives manual rework). */
  autoReworkRounds?: number
  [key: string]: any
}

export interface TicketEvent {
  at: string
  type: string
  actor?: string
  data?: Record<string, any>
}

export interface TicketRound {
  at: string
  attempt: number
  kind?: 'initial' | 'retry' | 'rework'
  worktreePath?: string | null
  summary?: string | null
  commits?: number | null
  prNumber?: number | null
  reason?: string | null
}

export const MAX_TICKET_EVENTS = 500

export interface Epic {
  id: string
  title: string
  requirement: string
  targets?: Array<{ platform: string; project: string }>
  /** Append-only project memory: decisions / rework reasons / key notes (bounded). */
  decisions?: Array<{ at: string; note: string }>
  createdAt: string
  updatedAt: string
}

export interface TicketsState {
  tickets: Ticket[]
  seen: Record<string, string>
  epics?: Epic[]
}

export function ticketsFile(ctx: any, config: any): string {
  return path.join(stateDir(ctx, config), 'tickets.json')
}

export function worktreesRoot(ctx: any, config: any): string {
  return path.join(stateDir(ctx, config), 'worktrees')
}

let chain: Promise<unknown> = Promise.resolve()
/** Serialize every tickets.json read-modify-write in this process. */
export function serialize<T>(task: () => Promise<T>): Promise<T> {
  const next = chain.then(task, task)
  chain = next.then(
    () => undefined,
    () => undefined
  )
  return next
}

export async function readState(ctx: any, config: any): Promise<TicketsState> {
  try {
    const parsed = JSON.parse(await fs.readFile(ticketsFile(ctx, config), 'utf8'))
    if (parsed && Array.isArray(parsed.tickets)) {
      return {
        tickets: parsed.tickets,
        seen: parsed.seen && typeof parsed.seen === 'object' ? parsed.seen : {},
        ...(Array.isArray(parsed.epics) ? { epics: parsed.epics } : {})
      }
    }
  } catch (error: any) {
    // A missing file just means an empty queue; a corrupt one is archived next to the
    // original instead of being silently overwritten with an empty queue on the next write.
    if (error?.code !== 'ENOENT') {
      await archiveCorruptTickets(ctx, config, error)
      return { tickets: [], seen: {} }
    }
  }
  return { tickets: [], seen: {} }
}

async function archiveCorruptTickets(ctx: any, config: any, _error: unknown): Promise<string | null> {
  // Keep the damaged file for inspection, but never leave it in place: every read of a
  // corrupt tickets.json would otherwise archive another copy and the next write would
  // still overwrite the original.
  const file = ticketsFile(ctx, config)
  for (let attempt = 0; attempt < 5; attempt++) {
    const backup = file + '.corrupt-' + Date.now() + (attempt ? '-' + attempt : '')
    try {
      await fs.rename(file, backup)
      return backup
    } catch (error: any) {
      if (error?.code === 'ENOENT') return null
    }
  }
  return null
}

export async function writeState(ctx: any, config: any, state: TicketsState): Promise<void> {
  const file = ticketsFile(ctx, config)
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = file + '.tmp-' + process.pid + '-' + Math.random().toString(16).slice(2)
  await fs.writeFile(
    tmp,
    JSON.stringify(
      { v: 1, savedAt: new Date().toISOString(), tickets: state.tickets, seen: state.seen, ...(state.epics ? { epics: state.epics } : {}) },
      null,
      2
    ),
    'utf8'
  )
  await fs.rename(tmp, file)
}

/** List tickets, newest first (bounded). */
export async function listTickets(
  ctx: any,
  config: any = {},
  { state: stateFilter = '', limit = 100 }: { state?: string; limit?: number | string } = {}
): Promise<{ items: Ticket[]; total: number }> {
  const data = await readState(ctx, config)
  let items = data.tickets.slice().reverse()
  if (stateFilter) items = items.filter((t) => t.state === stateFilter)
  const max = Math.max(1, Math.min(500, Number(limit) || 100))
  return { items: items.slice(0, max), total: items.length }
}

/** One ticket by id. */
export async function getTicket(ctx: any, config: any = {}, id: unknown): Promise<Ticket> {
  const data = await readState(ctx, config)
  const ticket = data.tickets.find((t) => t.id === String(id ?? ''))
  if (!ticket) throw new PlatformError('not_found', 'ticket not found: ' + String(id ?? ''))
  return ticket
}

/** Build the deterministic dedupe key of a trigger. */
export function triggerKeyOf(input: any = {}): string {
  const trigger = String(input.trigger ?? 'manual')
  const platform = String(input.platform ?? '')
  const project = String(input.project ?? '')
  const number = input.number === undefined || input.number === null || input.number === '' ? '' : String(input.number)
  if (trigger === 'mention') return `mention:${platform}:${project}#${number}:c${String(input.commentId ?? '')}`
  if (trigger === 'label') return `label:${platform}:${project}#${number}:${String(input.label ?? '').toLowerCase()}`
  return input.triggerKey ? String(input.triggerKey).slice(0, 200) : ''
}

function invalidPlatformMessage(): string {
  return 'ticket needs platform (' + PLATFORM_IDS.join('|') + ') and project (owner/repo)'
}

/**
 * For an anydev placement, consult anydev's read-only resolve route and enrich the execution
 * object: auto-fill execHandle from envId, capture envStatus/expectedStopTime/resolvedAt, and
 * produce a non-blocking warning when the environment is not running / not registered /
 * unknown. Returns the original execution untouched for local tickets.
 */
async function resolveAnydevPlacement(ctx: any, input: any): Promise<{ execution?: any; warning?: string }> {
  if (!input || typeof input !== 'object') return {}
  let exec: any
  try {
    exec = normalizeTicketExecution(input)
  } catch {
    return {}
  }
  if (exec.backend !== 'anydev') return { execution: exec }
  const result: AnydevResolveResult = await anydevResolve(ctx, { envId: exec.envId, execHandle: exec.execHandle })
  const now = new Date().toISOString()
  if (!result.found || !result.env) {
    return {
      execution: { ...exec, resolvedAt: now },
      warning:
        'anydev resolve: ' + (result.reason || 'environment not found') + ' (ticket can still be created; it will be re-validated when run)'
    }
  }
  const env = result.env
  const next: any = { ...exec }
  if (!next.execHandle && env.execHandle) next.execHandle = env.execHandle
  if (!next.envId && env.envId) next.envId = env.envId
  // Keep a locally supplied execHandle if it differs: surface it rather than silently overriding.
  let warning: string | undefined
  if (exec.execHandle && env.execHandle && exec.execHandle !== env.execHandle) {
    warning = 'anydev resolve: execHandle ' + exec.execHandle + ' differs from the environment domain ' + env.execHandle
  }
  if (env.status && env.status !== 'running') {
    warning = (warning ? warning + '; ' : '') + 'anydev environment ' + env.envId + ' is ' + env.status + ', not running'
  }
  if (env.execHost === false) {
    warning =
      (warning ? warning + '; ' : '') +
      'anydev environment ' +
      env.envId +
      ' is not registered as a DSH execution host' +
      (env.execHostError ? ' (' + env.execHostError + ')' : '')
  }
  next.envStatus = env.status || next.envStatus
  if (env.expectedStopTime) next.expectedStopTime = env.expectedStopTime
  next.resolvedAt = now
  return { execution: next, ...(warning ? { warning } : {}) }
}

/** Fail closed on an explicitly requested but unsafe start ref, instead of silently ignoring it. */
function assertSafeBaseRef(baseRef: unknown): void {
  if (baseRef === undefined || baseRef === null || baseRef === '') return
  if (!safeBaseRef(baseRef)) throw new PlatformError('invalid', 'baseRef must be a plain branch/remote ref like origin/main')
}

/** Record one new ticket (deduped by triggerKey). Returns { ticket, replayed }. */
export async function createTicket(ctx: any, config: any = {}, input: any = {}): Promise<any> {
  const policy = ticketPolicy(config)
  if (!policy.enabled)
    throw new PlatformError(
      'forbidden',
      'ticket engine is disabled: set ticketsEnabled=true in the dsh-tracker config (DSH 设置 → 项目追踪 → 工单引擎)'
    )
  if (input.dryRun === true) return createTicketPlan(ctx, config, input)
  // Read-only linkage: for anydev tickets, ask anydev's resolve route for the environment's
  // live metadata (execHandle, status, auto-sleep deadline). Failure degrades to a warning and
  // never blocks creation; the authoritative check is repeated again in runTicket.
  const resolved = await resolveAnydevPlacement(ctx, input.execution)
  if (resolved.warning) {
    const execution = resolved.execution
    input = { ...input, execution }
    input.__anydevWarning = resolved.warning
  } else if (resolved.execution) {
    input = { ...input, execution: resolved.execution }
  }
  const platform = String(input.platform ?? '')
  const project = String(input.project ?? '')
  if (!(PLATFORM_IDS as string[]).includes(platform) || !validTicketProject(project, platform)) {
    throw new PlatformError('invalid', invalidPlatformMessage())
  }
  const title = String(input.title ?? '')
    .trim()
    .slice(0, 300)
  if (!title) throw new PlatformError('invalid', 'title is required for a ticket')
  assertSafeBaseRef(input.baseRef)
  // dir is a local repository hint, not an arbitrary path: it must be an absolute path inside
  // the configured localRoots (or DSH workspace roots when localRoots is empty).
  if (input.dir && !dirWithinScanRoots(ctx, config, input.dir)) {
    throw new PlatformError(
      'forbidden',
      'ticket dir must be inside localRoots / the DSH workspace roots: ' + String(input.dir).slice(0, 200)
    )
  }
  const trigger = TICKET_TRIGGERS.includes(input.trigger) ? input.trigger : 'manual'
  const number = input.number === undefined || input.number === null || input.number === '' ? null : String(input.number)
  const execution = normalizeTicketExecution(input.execution)
  const key = triggerKeyOf({ ...input, trigger, platform, project, number })
  const parent = input.parent ? String(input.parent).trim() : ''
  const priorityRaw = Number(input.priority)
  const priority = Number.isFinite(priorityRaw) && priorityRaw >= 1 && priorityRaw <= 5 ? Math.floor(priorityRaw) : 3
  return serialize(async () => {
    const data = await readState(ctx, config)
    if (parent) {
      if (!(data.epics || []).some((e) => e.id === parent)) throw new PlatformError('invalid', 'parent epic not found: ' + parent)
    }
    const dup = key ? data.tickets.find((t) => t.triggerKey === key) : null
    if (dup) return { ticket: dup, replayed: true }
    const dependsOn = Array.isArray(input.dependsOn)
      ? [...new Set(input.dependsOn.map((d: any) => String(d ?? '').trim()).filter((d: string) => /^tkt-[A-Za-z0-9_-]+$/.test(d)))].slice(
          0,
          20
        )
      : []
    await validateDependsOn(ctx, config, dependsOn as string[], null)
    const now = new Date().toISOString()
    const ticket: Ticket = {
      id: 'tkt-' + Date.now().toString(36) + '-' + randomUUID().slice(0, 8),
      trigger,
      triggerKey: key,
      platform,
      project,
      number,
      title,
      instruction: String(input.instruction ?? input.body ?? '').slice(0, 4000),
      issueUrl: String(input.issueUrl ?? '').slice(0, 500),
      ...(input.instructionSource ? { instructionSource: String(input.instructionSource).slice(0, 40) } : {}),
      ...(input.dir && path.isAbsolute(String(input.dir)) ? { dir: String(input.dir) } : {}),
      execution,
      ...(dependsOn.length ? { dependsOn } : {}),
      ...(parent ? { parent } : {}),
      priority,
      ...(safeBaseRef(input.baseRef) ? { baseRef: safeBaseRef(input.baseRef) } : {}),
      author: String(input.author ?? '').slice(0, 100),
      dryRun: input.dryRun === true,
      // Mention-triggered tickets come from comment text written by anyone who can comment on
      // the repo. They are queued but NOT runnable until a person explicitly approves them via
      // ticket_run. label/manual tickets are trusted (a maintainer applied the label / created it).
      ...(trigger === 'mention' ? { requiresApproval: true, approved: false } : { requiresApproval: false, approved: true }),
      state: 'queued',
      attempts: 0,
      createdAt: now,
      updatedAt: now,
      ...(typeof input.__anydevWarning === 'string' && input.__anydevWarning
        ? { executionWarning: input.__anydevWarning.slice(0, 500) }
        : {}),
      events: [{ at: now, type: 'created', data: { trigger, platform, project, ...(parent ? { parent } : {}), priority } }],
      history: [
        {
          at: now,
          state: 'queued',
          note: trigger === 'mention' ? 'created (mention) — awaiting explicit approval' : 'created (' + trigger + ')'
        },
        ...(typeof input.__anydevWarning === 'string' && input.__anydevWarning
          ? [{ at: now, state: 'queued', note: 'warning: ' + input.__anydevWarning.slice(0, 300) }]
          : [])
      ]
    }
    data.tickets.push(ticket)
    if (data.tickets.length > 500) data.tickets = data.tickets.slice(-500)
    await writeState(ctx, config, data)
    return { ticket, replayed: false }
  })
}

/**
 * Dry-run for ticket creation: validate and return the queued-ticket plan without writing
 * tickets.json, so a dry-run can never be picked up by the queue pump or run by a worker.
 */
async function createTicketPlan(ctx: any, config: any, input: any = {}): Promise<any> {
  const platform = String(input.platform ?? '')
  const project = String(input.project ?? '')
  if (!(PLATFORM_IDS as string[]).includes(platform) || !validTicketProject(project, platform)) {
    throw new PlatformError('invalid', invalidPlatformMessage())
  }
  const title = String(input.title ?? '')
    .trim()
    .slice(0, 300)
  if (!title) throw new PlatformError('invalid', 'title is required for a ticket')
  assertSafeBaseRef(input.baseRef)
  const trigger = TICKET_TRIGGERS.includes(input.trigger) ? input.trigger : 'manual'
  const number = input.number === undefined || input.number === null || input.number === '' ? null : String(input.number)
  const key = triggerKeyOf({ ...input, trigger, platform, project, number })
  const execution = normalizeTicketExecution(input.execution)
  const dependsOn = Array.isArray(input.dependsOn)
    ? [...new Set(input.dependsOn.map((d: any) => String(d ?? '').trim()).filter((d: string) => /^tkt-[A-Za-z0-9_-]+$/.test(d)))].slice(
        0,
        20
      )
    : []
  if (input.dir && !dirWithinScanRoots(ctx, config, input.dir)) {
    throw new PlatformError(
      'forbidden',
      'ticket dir must be inside localRoots / the DSH workspace roots: ' + String(input.dir).slice(0, 200)
    )
  }
  const plan = {
    action: 'ticket.create',
    platform,
    project,
    ...(number ? { number } : {}),
    title,
    trigger,
    ...(key ? { triggerKey: key } : {}),
    ...(input.dir && path.isAbsolute(String(input.dir)) ? { dir: String(input.dir) } : {}),
    execution,
    ...(dependsOn.length ? { dependsOn } : {}),
    ...(safeBaseRef(input.baseRef) ? { baseRef: safeBaseRef(input.baseRef) } : {}),
    instructionLength: String(input.instruction ?? input.body ?? '').slice(0, 4000).length,
    ...(trigger === 'mention'
      ? { requiresApproval: true, willAutoRun: false, note: 'mention-triggered tickets need explicit ticket_run approval' }
      : {}),
    willQueue: true,
    willStartWorker: false
  }
  return { dryRun: true, executed: false, plan, ticket: null, replayed: false }
}

export async function patchTicket(ctx: any, config: any, id: unknown, patch: Partial<Ticket> & Record<string, any>): Promise<Ticket> {
  return serialize(async () => {
    const data = await readState(ctx, config)
    const index = data.tickets.findIndex((t) => t.id === id)
    if (index < 0) throw new PlatformError('not_found', 'ticket not found: ' + id)
    const next = { ...data.tickets[index], ...patch, updatedAt: new Date().toISOString() }
    data.tickets[index] = next
    await writeState(ctx, config, data)
    return next
  })
}

export function addHistory(ticket: Partial<Ticket> | null | undefined, state: string, note: unknown): TicketHistoryEntry[] {
  const history = Array.isArray(ticket?.history) ? ticket.history.slice(-30) : []
  history.push({ at: new Date().toISOString(), state, note: String(note ?? '').slice(0, 300) })
  return history
}

/** Append one semantic event to the ticket's bounded event stream (does not touch history). */
export function appendEvent(
  ticket: Partial<Ticket> | null | undefined,
  type: string,
  data: Record<string, any> = {},
  actor?: string
): TicketEvent[] {
  const events = Array.isArray(ticket?.events) ? ticket.events.slice(-(MAX_TICKET_EVENTS - 1)) : []
  events.push({
    at: new Date().toISOString(),
    type: String(type).slice(0, 80),
    ...(actor ? { actor: String(actor).slice(0, 80) } : {}),
    ...(Object.keys(data).length ? { data } : {})
  })
  return events
}

/** Patch one ticket with an appended event in a single locked write. */
export async function patchTicketEvent(
  ctx: any,
  config: any,
  id: unknown,
  patch: Partial<Ticket> & Record<string, any>,
  type: string,
  data: Record<string, any> = {},
  actor?: string
): Promise<Ticket> {
  return serialize(async () => {
    const dataState = await readState(ctx, config)
    const index = dataState.tickets.findIndex((t) => t.id === id)
    if (index < 0) throw new PlatformError('not_found', 'ticket not found: ' + id)
    const current = dataState.tickets[index]
    const next = { ...current, ...patch, events: appendEvent(current, type, data, actor), updatedAt: new Date().toISOString() }
    dataState.tickets[index] = next
    await writeState(ctx, config, dataState)
    return next
  })
}

/** Reject unknown dependency ids and dependency cycles (A→B→A) before a ticket is written. */
export async function validateDependsOn(ctx: any, config: any, dependsOn: string[], selfId: string | null = null): Promise<void> {
  const data = await readState(ctx, config)
  const byId = new Map(data.tickets.map((t) => [t.id, t]))
  for (const dep of dependsOn) {
    if (selfId && dep === selfId) throw new PlatformError('invalid', 'ticket cannot depend on itself')
    if (!byId.has(dep)) throw new PlatformError('invalid', 'dependsOn refers to unknown ticket ' + dep)
  }
  // Cycle detection: walk dependency edges; a cycle is any path that reaches selfId or repeats.
  const seen = new Set<string>()
  const visit = (id: string, stack: Set<string>): boolean => {
    if (stack.has(id)) return true
    if (seen.has(id)) return false
    seen.add(id)
    stack.add(id)
    const t: any = byId.get(id)
    for (const dep of Array.isArray(t?.dependsOn) ? t.dependsOn : []) if (visit(dep, stack)) return true
    stack.delete(id)
    return false
  }
  for (const dep of dependsOn) {
    const stack = new Set<string>()
    if (selfId) stack.add(selfId)
    if (visit(dep, stack)) throw new PlatformError('invalid', 'dependsOn would create a dependency cycle')
  }
}

/** Move a settled ticket into a rework round that continues on its existing worktree/PR. */
export async function reworkTicket(ctx: any, config: any = {}, id: unknown, input: { reason?: string } = {}): Promise<Ticket> {
  return serialize(async () => {
    const data = await readState(ctx, config)
    const index = data.tickets.findIndex((t) => t.id === id)
    if (index < 0) throw new PlatformError('not_found', 'ticket not found: ' + id)
    const ticket = data.tickets[index]
    if (!['done', 'failed', 'cancelled'].includes(ticket.state)) {
      throw new PlatformError('conflict', 'only done/failed/cancelled tickets can be reworked (state is ' + ticket.state + ')')
    }
    if (!ticket.worktree || !ticket.worktree.path || !ticket.worktree.branch) {
      throw new PlatformError('conflict', 'ticket ' + ticket.id + ' has no worktree to rework')
    }
    const now = new Date().toISOString()
    const next: Ticket = {
      ...ticket,
      state: 'queued',
      rework: { active: true, at: now, reason: String(input.reason ?? '').slice(0, 500) || null },
      error: null,
      updatedAt: now,
      finishedAt: null,
      lease: null,
      history: addHistory(ticket, 'queued', 'rework queued' + (input.reason ? ': ' + String(input.reason).slice(0, 160) : '')),
      events: appendEvent(ticket, 'rework_queued', { reason: String(input.reason ?? '').slice(0, 500) || null })
    }
    data.tickets[index] = next
    await writeState(ctx, config, data)
    return next
  })
}

/** Create a parent requirement/epic that groups tickets. */
export async function createEpic(
  ctx: any,
  config: any = {},
  input: { title?: string; requirement?: string; targets?: any[] } = {}
): Promise<Epic> {
  return serialize(async () => {
    const data = await readState(ctx, config)
    const now = new Date().toISOString()
    const epic: Epic = {
      id: 'req-' + Date.now().toString(36) + '-' + randomUUID().slice(0, 6),
      title:
        String(input.title ?? '')
          .trim()
          .slice(0, 200) ||
        String(input.requirement ?? '')
          .trim()
          .slice(0, 60) ||
        'Requirement',
      requirement: String(input.requirement ?? '').slice(0, 8000),
      ...(Array.isArray(input.targets) && input.targets.length ? { targets: input.targets } : {}),
      createdAt: now,
      updatedAt: now
    }
    data.epics = [...(data.epics || []), epic]
    await writeState(ctx, config, data)
    return epic
  })
}

export async function listEpics(ctx: any, config: any = {}): Promise<Epic[]> {
  const data = await readState(ctx, config)
  return (data.epics || []).slice().reverse()
}

export async function getEpic(ctx: any, config: any = {}, id: unknown): Promise<Epic | null> {
  const data = await readState(ctx, config)
  return (data.epics || []).find((e) => e.id === id) || null
}

/** Aggregate progress of an epic's tickets (derived, never stored). */
export async function epicProgress(ctx: any, config: any = {}, id: unknown): Promise<any> {
  const data = await readState(ctx, config)
  const epic = (data.epics || []).find((e) => e.id === id)
  if (!epic) return null
  const children = data.tickets.filter((t) => t.parent === id)
  const count = (state: string) => children.filter((t) => t.state === state).length
  return {
    epic,
    total: children.length,
    done: count('done'),
    failed: count('failed'),
    running: count('running'),
    waitingInput: count('waiting_input'),
    queued: count('queued'),
    cancelled: count('cancelled'),
    skipped: count('skipped'),
    children: children.map((t) => ({ id: t.id, title: t.title, state: t.state, dependsOn: t.dependsOn || [] }))
  }
}

/** Append one decision/note to an epic's project memory (bounded, serialized). */
export async function recordEpicDecision(ctx: any, config: any = {}, epicId: unknown, note: unknown): Promise<Epic | null> {
  return serialize(async () => {
    const data = await readState(ctx, config)
    const epics = data.epics || []
    const index = epics.findIndex((e) => e.id === epicId)
    if (index < 0) return null
    const epic = epics[index]
    const decisions = [...(epic.decisions || []), { at: new Date().toISOString(), note: String(note ?? '').slice(0, 500) }].slice(-30)
    epics[index] = { ...epic, decisions, updatedAt: new Date().toISOString() }
    data.epics = epics
    await writeState(ctx, config, data)
    return epics[index]
  })
}

/** Compact epic summary for prompts (requirement + recent decisions, bounded). */
export async function epicSummary(ctx: any, config: any = {}, epicId: unknown): Promise<string> {
  if (!epicId) return ''
  const epic = await getEpic(ctx, config, epicId)
  if (!epic) return ''
  const lines = ['## 项目记忆（Epic）', '- 标题: ' + epic.title, '- 需求: ' + String(epic.requirement || '').slice(0, 800)]
  const decisions = epic.decisions || []
  if (decisions.length) {
    lines.push('- 近期决策/返工原因:')
    for (const d of decisions.slice(-5)) lines.push('  - ' + d.at.slice(0, 19).replace('T', ' ') + ' ' + String(d.note).slice(0, 200))
  }
  return lines.join('\n')
}
