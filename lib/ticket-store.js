/** Durable ticket store: serialized JSON state, CRUD and history helpers. */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { stateDir } from './governance.js'
import { PlatformError } from './platforms/errors.js'
import { TICKET_TRIGGERS, ticketPolicy, validTicketProject } from './ticket-policy.js'
import { dirWithinScanRoots } from './localgit.js'

export function ticketsFile(ctx, config) {
  return path.join(stateDir(ctx, config), 'tickets.json')
}

function worktreesRoot(ctx, config) {
  return path.join(stateDir(ctx, config), 'worktrees')
}

let chain = Promise.resolve()
/** Serialize every tickets.json read-modify-write in this process. */
function serialize(task) {
  const next = chain.then(task, task)
  chain = next.then(
    () => undefined,
    () => undefined
  )
  return next
}

async function readState(ctx, config) {
  try {
    const parsed = JSON.parse(await fs.readFile(ticketsFile(ctx, config), 'utf8'))
    if (parsed && Array.isArray(parsed.tickets)) {
      return { tickets: parsed.tickets, seen: parsed.seen && typeof parsed.seen === 'object' ? parsed.seen : {} }
    }
  } catch (error) {
    // A missing file just means an empty queue; a corrupt one is archived next to the
    // original instead of being silently overwritten with an empty queue on the next write.
    if (error?.code !== 'ENOENT') {
      await archiveCorruptTickets(ctx, config, error)
      return { tickets: [], seen: {} }
    }
  }
  return { tickets: [], seen: {} }
}

async function archiveCorruptTickets(ctx, config, error) {
  // Keep the damaged file for inspection, but never leave it in place: every read of a
  // corrupt tickets.json would otherwise archive another copy and the next write would
  // still overwrite the original.
  const file = ticketsFile(ctx, config)
  for (let attempt = 0; attempt < 5; attempt++) {
    const backup = file + '.corrupt-' + Date.now() + (attempt ? '-' + attempt : '')
    try {
      await fs.rename(file, backup)
      return backup
    } catch (error) {
      if (error?.code === 'ENOENT') return null
    }
  }
  return null
}

async function writeState(ctx, config, state) {
  const file = ticketsFile(ctx, config)
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = file + '.tmp-' + process.pid + '-' + Math.random().toString(16).slice(2)
  await fs.writeFile(tmp, JSON.stringify({ v: 1, savedAt: new Date().toISOString(), tickets: state.tickets, seen: state.seen }, null, 2), 'utf8')
  await fs.rename(tmp, file)
}

/** List tickets, newest first (bounded). */
export async function listTickets(ctx, config = {}, { state: stateFilter = '', limit = 100 } = {}) {
  const data = await readState(ctx, config)
  let items = data.tickets.slice().reverse()
  if (stateFilter) items = items.filter((t) => t.state === stateFilter)
  const max = Math.max(1, Math.min(500, Number(limit) || 100))
  return { items: items.slice(0, max), total: items.length }
}

/** One ticket by id. */
export async function getTicket(ctx, config = {}, id) {
  const data = await readState(ctx, config)
  const ticket = data.tickets.find((t) => t.id === String(id ?? ''))
  if (!ticket) throw new PlatformError('not_found', 'ticket not found: ' + String(id ?? ''))
  return ticket
}
// Expose internal store helpers to the runner/trigger modules in this package.
/** Build the deterministic dedupe key of a trigger. */
export function triggerKeyOf(input = {}) {
  const trigger = String(input.trigger ?? 'manual')
  const platform = String(input.platform ?? '')
  const project = String(input.project ?? '')
  const number = input.number === undefined || input.number === null || input.number === '' ? '' : String(input.number)
  if (trigger === 'mention') return `mention:${platform}:${project}#${number}:c${String(input.commentId ?? '')}`
  if (trigger === 'label') return `label:${platform}:${project}#${number}:${String(input.label ?? '').toLowerCase()}`
  return input.triggerKey ? String(input.triggerKey).slice(0, 200) : ''
}

/** Record one new ticket (deduped by triggerKey). Returns { ticket, replayed }. */
export async function createTicket(ctx, config = {}, input = {}) {
  const policy = ticketPolicy(config)
  if (!policy.enabled) throw new PlatformError('forbidden', 'ticket engine is disabled: set ticketsEnabled=true in the dsh-tracker config (DSH 设置 → 项目追踪 → 工单引擎)')
  if (input.dryRun === true) return createTicketPlan(ctx, config, input)
  const platform = String(input.platform ?? '')
  const project = String(input.project ?? '')
  if (!['github', 'gitee'].includes(platform) || !validTicketProject(project)) {
    throw new PlatformError('invalid', 'ticket needs platform (github|gitee) and project (owner/repo)')
  }
  const title = String(input.title ?? '')
    .trim()
    .slice(0, 300)
  if (!title) throw new PlatformError('invalid', 'title is required for a ticket')
  // dir is a local repository hint, not an arbitrary path: it must be an absolute path inside
  // the configured localRoots (or DSH workspace roots when localRoots is empty).
  if (input.dir && !dirWithinScanRoots(ctx, config, input.dir)) {
    throw new PlatformError('forbidden', 'ticket dir must be inside localRoots / the DSH workspace roots: ' + String(input.dir).slice(0, 200))
  }
  const trigger = TICKET_TRIGGERS.includes(input.trigger) ? input.trigger : 'manual'
  const number = input.number === undefined || input.number === null || input.number === '' ? null : String(input.number)
  const key = triggerKeyOf({ ...input, trigger, platform, project, number })
  return serialize(async () => {
    const data = await readState(ctx, config)
    const dup = key ? data.tickets.find((t) => t.triggerKey === key) : null
    if (dup) return { ticket: dup, replayed: true }
    const now = new Date().toISOString()
    const ticket = {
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
      history: [{ at: now, state: 'queued', note: trigger === 'mention' ? 'created (mention) — awaiting explicit approval' : 'created (' + trigger + ')' }]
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
async function createTicketPlan(ctx, config, input = {}) {
  const platform = String(input.platform ?? '')
  const project = String(input.project ?? '')
  if (!['github', 'gitee'].includes(platform) || !validTicketProject(project)) {
    throw new PlatformError('invalid', 'ticket needs platform (github|gitee) and project (owner/repo)')
  }
  const title = String(input.title ?? '')
    .trim()
    .slice(0, 300)
  if (!title) throw new PlatformError('invalid', 'title is required for a ticket')
  const trigger = TICKET_TRIGGERS.includes(input.trigger) ? input.trigger : 'manual'
  const number = input.number === undefined || input.number === null || input.number === '' ? null : String(input.number)
  const key = triggerKeyOf({ ...input, trigger, platform, project, number })
  if (input.dir && !dirWithinScanRoots(ctx, config, input.dir)) {
    throw new PlatformError('forbidden', 'ticket dir must be inside localRoots / the DSH workspace roots: ' + String(input.dir).slice(0, 200))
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
    instructionLength: String(input.instruction ?? input.body ?? '').slice(0, 4000).length,
    ...(trigger === 'mention' ? { requiresApproval: true, willAutoRun: false, note: 'mention-triggered tickets need explicit ticket_run approval' } : {}),
    willQueue: true,
    willStartWorker: false
  }
  return { dryRun: true, executed: false, plan, ticket: null, replayed: false }
}

async function patchTicket(ctx, config, id, patch) {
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

function addHistory(ticket, state, note) {
  const history = Array.isArray(ticket.history) ? ticket.history.slice(-30) : []
  history.push({ at: new Date().toISOString(), state, note: String(note ?? '').slice(0, 300) })
  return history
}

// Expose store helpers to the runner/trigger modules in this package.
export { worktreesRoot, serialize, readState, writeState, patchTicket, addHistory }
