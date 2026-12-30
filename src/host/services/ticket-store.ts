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
  [key: string]: any
}

export interface TicketsState {
  tickets: Ticket[]
  seen: Record<string, string>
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
      return { tickets: parsed.tickets, seen: parsed.seen && typeof parsed.seen === 'object' ? parsed.seen : {} }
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
    JSON.stringify({ v: 1, savedAt: new Date().toISOString(), tickets: state.tickets, seen: state.seen }, null, 2),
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
  return serialize(async () => {
    const data = await readState(ctx, config)
    const dup = key ? data.tickets.find((t) => t.triggerKey === key) : null
    if (dup) return { ticket: dup, replayed: true }
    const dependsOn = Array.isArray(input.dependsOn)
      ? [...new Set(input.dependsOn.map((d: any) => String(d ?? '').trim()).filter((d: string) => /^tkt-[A-Za-z0-9_-]+$/.test(d)))].slice(
          0,
          20
        )
      : []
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
