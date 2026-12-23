/** M2 ticket engine: triggers → durable queue → per-ticket worker session → result comment / draft PR. */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { stateDir } from './governance.js'
import { PlatformError } from './platforms/errors.js'
import { scanRepos } from './localgit.js'
import { createRoutes } from './routes.js'
import { runAsAgent } from './writegateway.js'

const execFileAsync = promisify(execFile)
const GIT_TIMEOUT = 30000

export const TICKET_STATES = ['queued', 'running', 'done', 'failed', 'cancelled', 'skipped']
export const TICKET_TRIGGERS = ['manual', 'mention', 'label']

// Same plain owner/repo rule the HTTP routes use: ticket.project is later passed to
// /pull/create and /issue/comment routes, so a ticket must not carry an unsafe slug.
const PROJECT_RE = /^[\p{L}\p{N}_.-]{1,100}\/[\p{L}\p{N}_.-]{1,100}$/u
function validTicketProject(project) {
  if (!PROJECT_RE.test(project)) return false
  const [owner, repo] = project.split('/')
  return owner !== '.' && owner !== '..' && repo !== '.' && repo !== '..'
}

/** Normalize ticket-related config (all defaults are off / empty unless stated). */
export function ticketPolicy(config = {}) {
  const list = (value) => (Array.isArray(value) ? value.map((v) => String(v).trim()).filter(Boolean) : [])
  return {
    enabled: config.ticketsEnabled === true,
    autoPr: config.ticketAutoPr === true,
    autoRun: config.ticketAutoRun === true,
    labels: list(config.ticketLabels),
    mentions: list(config.ticketMentions),
    repos: list(config.ticketRepos),
    preset: typeof config.ticketPreset === 'string' && config.ticketPreset.trim() ? config.ticketPreset.trim() : 'standard',
    timeoutMs:
      Number.isFinite(Number(config.ticketTimeoutSec)) && Number(config.ticketTimeoutSec) > 0
        ? Math.min(3600, Math.max(30, Number(config.ticketTimeoutSec))) * 1000
        : 20 * 60 * 1000
  }
}

/** Normalize ticketRepos entries ('owner/repo' or 'github:owner/repo') to {platform, project}. */
export function ticketRepoList(config = {}) {
  return ticketPolicy(config).repos.map((entry) => {
    const colon = entry.indexOf(':')
    if (colon > 0) {
      const platform = entry.slice(0, colon)
      const project = entry.slice(colon + 1)
      if (platform === 'github' || platform === 'gitee') return { platform, project }
    }
    return { platform: 'github', project: entry }
  })
}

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
      ...(input.dir && path.isAbsolute(String(input.dir)) ? { dir: String(input.dir) } : {}),
      author: String(input.author ?? '').slice(0, 100),
      dryRun: input.dryRun === true,
      state: 'queued',
      attempts: 0,
      createdAt: now,
      updatedAt: now,
      history: [{ at: now, state: 'queued', note: 'created (' + trigger + ')' }]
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Run one git command inside dir; throws PlatformError('unavailable') with a bounded message. */
async function runGit(dir, args, { timeout = GIT_TIMEOUT } = {}) {
  try {
    const { stdout } = await execFileAsync('git', ['-C', dir, ...args], {
      encoding: 'utf8',
      timeout,
      windowsHide: true,
      maxBuffer: 8 * 1024 * 1024
    })
    return String(stdout)
  } catch (error) {
    const detail = String(error?.stderr ?? error?.message ?? error)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 300)
    throw new PlatformError('unavailable', 'git ' + args[0] + ' failed: ' + detail)
  }
}

/** Find the local checkout for a ticket: explicit dir, or a scanned repo with the same remote slug. */
export async function resolveTicketRepo(ctx, config, ticket) {
  if (ticket?.dir && path.isAbsolute(String(ticket.dir))) {
    const dir = path.resolve(String(ticket.dir))
    try {
      const stat = await fs.stat(path.join(dir, '.git'))
      if (stat) return { dir, name: path.basename(dir) }
    } catch {}
    throw new PlatformError('not_found', 'ticket dir is not a git repository: ' + dir)
  }
  const snapshot = await scanRepos(ctx, config, { force: true })
  const hit = snapshot.repos.find((r) => r.slug === ticket.project && (!r.platform || !ticket.platform || r.platform === ticket.platform))
  if (!hit) {
    throw new PlatformError('not_found', 'no local checkout for ' + ticket.platform + ':' + ticket.project + ' — put the repository under localRoots or pass dir on ticket_create')
  }
  return { dir: hit.dir, name: hit.name }
}

/** Suggested default branch: origin/HEAD, else main/master, else the checked-out branch. */
async function defaultBranchOf(repoDir) {
  try {
    const ref = (await runGit(repoDir, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])).trim()
    const name = ref.split('/').slice(1).join('/')
    if (name) return name
  } catch {}
  for (const candidate of ['main', 'master']) {
    try {
      await runGit(repoDir, ['rev-parse', '--verify', 'refs/heads/' + candidate])
      return candidate
    } catch {}
  }
  try {
    return (await runGit(repoDir, ['branch', '--show-current'])).trim() || 'main'
  } catch {
    return 'main'
  }
}

/** Worker instructions: act only in the worktree, run tests, do not commit/push or touch other repos. */
export function buildWorkerPrompt(ticket, worktree) {
  const lines = [
    '# 项目追踪工单 ' + ticket.id,
    '',
    '你正在独立工单会话中工作。工作目录已切到该工单专属 git worktree：' + worktree.path,
    '分支: ' + worktree.branch + '（基于 ' + String(worktree.baseSha).slice(0, 10) + '）',
    '',
    '## 工单',
    '- 仓库: ' + ticket.platform + ':' + ticket.project + (ticket.number ? ' #' + ticket.number : ''),
    '- 标题: ' + ticket.title,
    ticket.issueUrl ? '- 链接: ' + ticket.issueUrl : '',
    '',
    ticket.instruction ? '## 原始需求 / 讨论\n' + String(ticket.instruction).slice(0, 3500) : '',
    '',
    '## 工作规则',
    '1. 只在当前 worktree 内改动；不要切到其他仓库或主工作区，不要动其他分支。',
    '2. 先读代码、找到根因；改动尽量小、聚焦这张工单，不顺手重构无关代码。',
    '3. 能跑测试就运行相关测试并确认通过；不能运行时在最终回答里说明原因。',
    '4. 不要执行 git commit、git push、gh pr create、创建/修改远程 issue 或评论——提交、开 PR、回帖由工单引擎负责。',
    '5. 如果信息不足或任务不适合动手改代码，直接停下，在最终回答里写清楚需要什么，不要硬改。',
    '6. 最终回答用简短 Markdown 总结：做了什么、改了哪些文件、测试结果、遗留风险（引擎会把它贴到工单/issue）。',
    ''
  ]
  return lines.filter((line) => line !== null).join('\n')
}

/** Extract the last non-empty assistant text from session events. */
export function lastAssistantText(events = []) {
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]
    if (!event || event.type !== 'assistant/message') continue
    const blocks = Array.isArray(event?.data?.message?.content) ? event.data.message.content : []
    const text = blocks
      .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('\n')
      .trim()
    if (text) return text
  }
  return ''
}

/** Wait for a worker session turn to end (a turn/end event after startSeq), bounded by timeout. */
async function waitForTurnEnd(agent, startSeq, { timeoutMs, signal, isCancelled }) {
  const deadline = Date.now() + timeoutMs
  let lastEvents = []
  while (Date.now() < deadline) {
    const session = agent.session
    let events = []
    try {
      events = typeof session.readEvents === 'function' ? await session.readEvents(startSeq) : session.snapshotEvents(startSeq)
    } catch {}
    lastEvents = Array.isArray(events) ? events : []
    if (isCancelled && (await isCancelled())) return { events: lastEvents, cancelled: true }
    const end = lastEvents.find((event) => event && event.type === 'turn/end')
    if (end) return { events: lastEvents, turnEnd: end.data?.reason ?? null, cancelled: false }
    if (signal?.aborted) return { events: lastEvents, cancelled: true }
    await sleep(500)
  }
  try {
    agent.cancel?.({ kind: 'user' })
  } catch {}
  throw new PlatformError('unavailable', 'worker session timed out after ' + Math.round(timeoutMs / 1000) + 's')
}

/** Create the worker session on DSH's SessionController and submit the ticket prompt. */
async function startWorkerSession(ctx, config, ticket, worktree, signal) {
  let controller = null
  try {
    controller = typeof ctx?.get === 'function' ? ctx.get('sessionController') : ctx?.sessionController
  } catch {}
  if (!controller || typeof controller.create !== 'function' || typeof controller.prompt !== 'function' || typeof controller.resolveAgent !== 'function') {
    throw new PlatformError('unsupported', 'DSH sessionController is unavailable in this composition; a ticket needs it to start a worker session')
  }
  const policy = ticketPolicy(config)
  const sessionId = 'session-' + randomUUID()
  let created = null
  try {
    created = await controller.create({ sessionId, cwd: worktree.path, agentPreset: policy.preset })
  } catch (error) {
    throw new PlatformError('unavailable', 'could not create worker session: ' + String(error?.message ?? error).slice(0, 300))
  }
  const actualId = String(created?.sessionId ?? sessionId)
  const resolved = await controller.resolveAgent(actualId)
  if (!resolved || !resolved.agent) {
    const remote = resolved?.error
    throw new PlatformError('unavailable', 'could not resolve worker agent: ' + String(remote?.message ?? remote ?? 'unknown').slice(0, 300))
  }
  const agent = resolved.agent
  try {
    const title = ctx?.get?.('sessionTitle')
    if (title && typeof title.rename === 'function') title.rename(agent.session, '工单 ' + ticket.id + ' · ' + ticket.title)
  } catch {}
  const startSeq = Number(agent.session?.seq ?? 0) || 0
  const requestId = 'ticket-' + ticket.id.replace(/[^A-Za-z0-9_-]/g, '-')
  const prompt = buildWorkerPrompt(ticket, worktree)
  try {
    await controller.prompt({ requestId, sessionId: actualId, mode: 'queue', content: [{ type: 'text', text: prompt }] }, signal ?? new AbortController().signal)
  } catch (error) {
    throw new PlatformError('unavailable', 'could not submit the ticket prompt: ' + String(error?.message ?? error).slice(0, 300))
  }
  return { sessionId: actualId, agent, startSeq, requestId }
}

/** Commit any uncommitted changes in the ticket worktree; returns commit count beyond base. */
async function commitWorktree(worktree, ticket) {
  const status = await runGit(worktree.path, ['status', '--porcelain'])
  if (status.trim()) {
    await runGit(worktree.path, ['add', '-A'])
    const message = 'chore(ticket): ' + ticket.title.slice(0, 120) + ' [' + ticket.id + ']'
    await runGit(worktree.path, ['-c', 'user.name=dsh-tracker', '-c', 'user.email=dsh-tracker@localhost', 'commit', '-q', '-m', message])
  }
  const countText = await runGit(worktree.path, ['rev-list', '--count', worktree.baseSha + '..HEAD'])
  const count = Number(countText.trim()) || 0
  const stat = (await runGit(worktree.path, ['diff', '--stat', worktree.baseSha + '..HEAD'])).trim()
  return { changes: status.trim() !== '', commits: count, stat: stat.slice(-2000) }
}

/** Run a platform write through the shared HTTP route (same validation, gates, audit and idempotency). */
async function callRoute(ctx, config, suffix, body, actor, deps = {}) {
  const routes = createRoutes({ ctx, config, loadAccounts: deps.loadAccounts, fetchImpl: deps.fetchImpl ?? globalThis.fetch }).routes
  const route = routes.find((r) => r.path.endsWith(suffix))
  if (!route) throw new PlatformError('unsupported', 'no route implements ' + suffix)
  const response = await runAsAgent(actor, () =>
    route.fetch(
      new Request('http://localhost/api/dsh-tracker' + suffix, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
      })
    )
  )
  let payload = null
  try {
    payload = await response.json()
  } catch {}
  if (!payload || payload.ok !== true) {
    const err = new PlatformError(String(payload?.error?.code ?? 'unavailable'), String(payload?.error?.message ?? 'request failed with status ' + response.status).slice(0, 600))
    throw err
  }
  return payload.value
}

/** Live worker agents by ticket id, used to cancel a running ticket. */
const activeWorkers = new Map()

/** Read the durable ticket state without throwing: used to detect a cancel during finalization. */
async function isTicketCancelled(ctx, config, id) {
  try {
    return (await getTicket(ctx, config, id)).state === 'cancelled'
  } catch {
    return false
  }
}

/** Cancel a running ticket: abort its worker session turn; the runner settles it as cancelled. */
export async function cancelTicket(ctx, config = {}, id) {
  // The check-and-set runs under the store lock so a concurrent finalize cannot be
  // overwritten: if the runner settled the ticket first (done/failed), cancel is a no-op.
  const result = await serialize(async () => {
    const data = await readState(ctx, config)
    const index = data.tickets.findIndex((t) => t.id === String(id ?? ''))
    if (index < 0) throw new PlatformError('not_found', 'ticket not found: ' + String(id ?? ''))
    const ticket = data.tickets[index]
    if (['done', 'failed', 'cancelled', 'skipped'].includes(ticket.state)) return ticket
    const now = new Date().toISOString()
    const next = { ...ticket, state: 'cancelled', cancelledAt: now, updatedAt: now, history: addHistory(ticket, 'cancelled', 'cancelled by request') }
    data.tickets[index] = next
    await writeState(ctx, config, data)
    return next
  })
  const agent = activeWorkers.get(result.id)
  if (agent && result.state === 'cancelled') {
    try {
      agent.cancel?.({ kind: 'user' })
    } catch {}
  }
  return result
}

/** Re-queue a failed or cancelled ticket; clears its previous error. */
export async function retryTicket(ctx, config = {}, id) {
  return serialize(async () => {
    const data = await readState(ctx, config)
    const index = data.tickets.findIndex((t) => t.id === String(id ?? ''))
    if (index < 0) throw new PlatformError('not_found', 'ticket not found: ' + String(id ?? ''))
    const ticket = data.tickets[index]
    if (ticket.dryRun === true) {
      throw new PlatformError('conflict', 'dry-run tickets are plans only and cannot be retried (state is ' + ticket.state + ')')
    }
    if (!['failed', 'cancelled', 'skipped'].includes(ticket.state)) {
      throw new PlatformError('conflict', 'only failed/cancelled/skipped tickets can be retried (state is ' + ticket.state + ')')
    }
    const now = new Date().toISOString()
    // A retry is a fresh attempt: clear results of the previous run so a queued/cancelled
    // ticket does not keep showing an old summary, PR link, diffstat or session id.
    const next = {
      ...ticket,
      state: 'queued',
      error: null,
      updatedAt: now,
      finishedAt: null,
      cancelledAt: null,
      sessionId: null,
      summary: null,
      changes: null,
      commits: 0,
      diffStat: null,
      prNumber: null,
      prUrl: null,
      commentUrl: null,
      warning: null,
      worktree: null,
      history: addHistory(ticket, 'queued', 're-queued for retry')
    }
    data.tickets[index] = next
    await writeState(ctx, config, data)
    return next
  })
}

/**
 * Run one queued ticket end to end: worktree → worker session → commit → optional draft PR → result comment.
 * The caller (tool/route) decides whether to await it; the ticket row is always settled.
 */
export async function runTicket(ctx, config = {}, id, deps = {}) {
  const policy = ticketPolicy(config)
  if (!policy.enabled) throw new PlatformError('forbidden', 'ticket engine is disabled: set ticketsEnabled=true in the dsh-tracker config')
  // queued -> running must be one atomic compare-and-set: two callers racing on the same
  // ticket must not both start a worker; the loser gets conflict with no side effects.
  let ticket = await serialize(async () => {
    const data = await readState(ctx, config)
    const index = data.tickets.findIndex((t) => t.id === String(id ?? ''))
    if (index < 0) throw new PlatformError('not_found', 'ticket not found: ' + String(id ?? ''))
    const current = data.tickets[index]
    if (current.state !== 'queued') throw new PlatformError('conflict', 'ticket ' + current.id + ' is ' + current.state + ', not queued')
    // Defense in depth: a queued ticket marked dryRun by an older version must never start a
    // worker session; dryRun is a plan, not a deferred execution.
    if (current.dryRun === true) throw new PlatformError('conflict', 'ticket ' + current.id + ' is a dry-run plan and cannot run')
    const now = new Date().toISOString()
    const next = {
      ...current,
      state: 'running',
      attempts: (current.attempts || 0) + 1,
      startedAt: now,
      updatedAt: now,
      error: null,
      history: addHistory(current, 'running', 'worker session starting')
    }
    data.tickets[index] = next
    await writeState(ctx, config, data)
    return next
  })
  const actor = { agent: ticket.id, callId: 'ticket-runner:' + ticket.id }
  const signal = deps.signal
  let worktree = null
  let worker = null
  try {
    const repo = await resolveTicketRepo(ctx, config, ticket)
    const baseBranch = await defaultBranchOf(repo.dir)
    const baseSha = (await runGit(repo.dir, ['rev-parse', baseBranch])).trim()
    const branch = 'ticket/' + ticket.id
    const worktreePath = path.join(worktreesRoot(ctx, config), ticket.id)
    await fs.mkdir(worktreesRoot(ctx, config), { recursive: true })
    try {
      await fs.stat(worktreePath)
      // A leftover worktree directory from an aborted attempt: remove the registration then prune.
      await runGit(repo.dir, ['worktree', 'remove', '--force', worktreePath]).catch(() => {})
      await fs.rm(worktreePath, { recursive: true, force: true })
    } catch {}
    // A previous attempt may have left its ticket branch behind; retry starts fresh from the base.
    try {
      await runGit(repo.dir, ['branch', '-D', branch])
    } catch {}
    await runGit(repo.dir, ['worktree', 'add', '-b', branch, worktreePath, baseBranch], { timeout: 60000 })
    worktree = { path: worktreePath, branch, baseBranch, baseSha, repoDir: repo.dir }
    ticket = await patchTicket(ctx, config, ticket.id, { worktree, history: addHistory(ticket, 'running', 'worktree ' + branch + ' @ ' + baseSha.slice(0, 10)) })
    // A cancel can land after queued->running but before the worker session exists.
    if (await isTicketCancelled(ctx, config, ticket.id)) {
      try {
        await runGit(worktree.repoDir, ['worktree', 'remove', '--force', worktree.path])
        await runGit(worktree.repoDir, ['branch', '-D', worktree.branch])
      } catch {}
      return patchTicket(ctx, config, ticket.id, { state: 'cancelled', history: addHistory(ticket, 'cancelled', 'cancelled before worker start') })
    }

    worker = await startWorkerSession(ctx, config, ticket, worktree, signal)
    activeWorkers.set(ticket.id, worker.agent)
    ticket = await patchTicket(ctx, config, ticket.id, { sessionId: worker.sessionId, history: addHistory(ticket, 'running', 'worker session ' + worker.sessionId) })
    const waited = await waitForTurnEnd(worker.agent, worker.startSeq, {
      timeoutMs: policy.timeoutMs,
      signal,
      isCancelled: async () => {
        try {
          const current = await getTicket(ctx, config, ticket.id)
          return current.state === 'cancelled'
        } catch {
          return false
        }
      }
    })
    if (waited.cancelled) {
      try {
        worker.agent.cancel?.({ kind: 'user' })
      } catch {}
      try {
        await runGit(worktree.repoDir, ['worktree', 'remove', '--force', worktree.path])
        await runGit(worktree.repoDir, ['branch', '-D', worktree.branch])
      } catch {}
      const current = await getTicket(ctx, config, ticket.id)
      await patchTicket(ctx, config, ticket.id, {
        state: 'cancelled',
        history: addHistory(current, 'cancelled', 'cancelled while running')
      })
      return getTicket(ctx, config, ticket.id)
    }
    const reasonKind = String(waited.turnEnd?.kind ?? 'completed')
    if (reasonKind !== 'completed') {
      const detail = String(waited.turnEnd?.message ?? waited.turnEnd?.error ?? '').slice(0, 300)
      throw new PlatformError('unavailable', 'worker turn ended with ' + reasonKind + (detail ? ': ' + detail : ''))
    }
    // A cancel can land after the turn ended but before the engine commits/pushes. Re-check
    // the durable ticket state at the side-effect boundaries so a cancelled ticket is never
    // pushed or overwritten to done.
    const isCancelled = async () => {
      try {
        return (await getTicket(ctx, config, ticket.id)).state === 'cancelled'
      } catch {
        return false
      }
    }
    const settleCancelled = async (note) => {
      try {
        worker?.agent?.cancel?.({ kind: 'user' })
      } catch {}
      try {
        await runGit(worktree.repoDir, ['worktree', 'remove', '--force', worktree.path])
        await runGit(worktree.repoDir, ['branch', '-D', worktree.branch])
      } catch {}
      const current = await getTicket(ctx, config, ticket.id)
      return patchTicket(ctx, config, ticket.id, { state: 'cancelled', history: addHistory(current, 'cancelled', note) })
    }
    if (await isCancelled()) return await settleCancelled('cancelled while finalizing')
    let summary = lastAssistantText(waited.events)
    if (!summary) summary = '(worker finished without assistant text)'
    ticket = await patchTicket(ctx, config, ticket.id, { summary: summary.slice(0, 12000) })

    const work = await commitWorktree(worktree, ticket)
    ticket = await patchTicket(ctx, config, ticket.id, {
      changes: work.changes,
      commits: work.commits,
      diffStat: work.stat,
      history: addHistory(ticket, 'running', 'worker finished: ' + work.commits + ' commit(s)')
    })
    if (await isCancelled()) return await settleCancelled('cancelled before push/PR; worktree discarded')

    let pr = null
    let prWarning = null
    const allowRepos = Array.isArray(config.allowRepos) ? config.allowRepos.map(String) : []
    const canWrite = config.writeEnabled === true && (allowRepos.length === 0 || allowRepos.includes(ticket.project))
    if (work.commits > 0 && policy.autoPr) {
      if (!canWrite) {
        prWarning = 'autoPr skipped: writeEnabled is off or the repo is not in allowRepos'
      } else {
        try {
          await runGit(worktree.path, ['push', '-u', 'origin', worktree.branch], { timeout: 120000 })
          const base = baseBranch
          const body = [
            '自动工单 ' + ticket.id + ' 的改动。',
            '',
            '### 工单',
            '- ' + ticket.title,
            ticket.issueUrl ? '- ' + ticket.issueUrl : '',
            '',
            '### 改动摘要',
            work.stat || '(no diffstat)',
            '',
            '### Worker 总结',
            summary.slice(0, 3000)
          ].join('\n')
          const created = await callRoute(
            ctx,
            config,
            '/pull/create',
            {
              platform: ticket.platform,
              project: ticket.project,
              title: 'ticket ' + ticket.id + ': ' + ticket.title.slice(0, 180),
              head: worktree.branch,
              base,
              body,
              draft: true,
              idempotencyKey: 'ticket-pr:' + ticket.id
            },
            actor,
            deps
          )
          pr = created
        } catch (error) {
          prWarning = 'autoPr failed: ' + String(error?.message ?? error).slice(0, 300)
        }
      }
    }

    // Result comment back to the source issue (when the ticket came from one).
    let commentUrl = null
    let commentWarning = null
    if (ticket.number) {
      if (!canWrite) {
        commentWarning = 'result comment skipped: writeEnabled is off or the repo is not in allowRepos'
      } else {
        try {
          const text = [
            '**DSH 工单 ' + ticket.id + ' 完成**',
            '',
            summary.slice(0, 6000),
            '',
            pr?.number ? '- PR: #' + pr.number + ' ' + (pr.webUrl ?? '') : '',
            '- 分支: ' + worktree.branch + '（本地 worktree，' + work.commits + ' 个提交）',
            '- 会话: ' + worker.sessionId
          ]
            .filter(Boolean)
            .join('\n')
          const posted = await callRoute(
            ctx,
            config,
            '/issue/comment',
            {
              platform: ticket.platform,
              project: ticket.project,
              number: String(ticket.number),
              body: text,
              idempotencyKey: 'ticket-result:' + ticket.id
            },
            actor,
            deps
          )
          commentUrl = posted?.htmlUrl ?? posted?.webUrl ?? null
        } catch (error) {
          commentWarning = 'result comment failed: ' + String(error?.message ?? error).slice(0, 300)
        }
      }
    }

    // Finalize inside the store lock: if a late cancel arrived during PR creation/comment
    // posting, keep the cancelled state instead of overwriting it with done.
    return await serialize(async () => {
      const data = await readState(ctx, config)
      const index = data.tickets.findIndex((t) => t.id === ticket.id)
      if (index < 0) throw new PlatformError('not_found', 'ticket not found: ' + ticket.id)
      const current = data.tickets[index]
      if (current.state === 'cancelled') return current
      const now = new Date().toISOString()
      const next = {
        ...current,
        state: 'done',
        finishedAt: now,
        updatedAt: now,
        prNumber: pr?.number ?? null,
        prUrl: pr?.webUrl ?? null,
        commentUrl,
        warning: [prWarning, commentWarning].filter(Boolean).join('; ') || null,
        history: addHistory(current, 'done', 'worker finished' + (pr?.number ? ', PR #' + pr.number : '') + (prWarning || commentWarning ? ' (warnings)' : ''))
      }
      data.tickets[index] = next
      await writeState(ctx, config, data)
      return next
    })
  } catch (error) {
    const message = String(error?.message ?? error).slice(0, 500)
    if (await isTicketCancelled(ctx, config, ticket.id)) {
      const current = await getTicket(ctx, config, ticket.id)
      return patchTicket(ctx, config, ticket.id, { error: null, history: addHistory(current, 'cancelled', 'settled while cancelling: ' + message.slice(0, 200)) })
    }
    return patchTicket(ctx, config, ticket.id, {
      state: 'failed',
      finishedAt: new Date().toISOString(),
      error: message,
      history: addHistory(ticket, 'failed', message)
    })
  } finally {
    activeWorkers.delete(ticket.id)
  }
}

/** Serialize runs so only one worker consumes the queue at a time. */
let runChain = Promise.resolve()
let runningTicketId = null
/** Tickets queued to run in this process (prevents the pump from double-scheduling). */
const scheduledIds = new Set()

/** Start a ticket run in the background; returns immediately with the ticket. */
export function queueTicketRun(ctx, config = {}, id, deps = {}) {
  const ticketId = String(id ?? '')
  if (scheduledIds.has(ticketId)) return { id: ticketId, scheduled: false, alreadyScheduled: true }
  scheduledIds.add(ticketId)
  const job = runChain.then(async () => {
    runningTicketId = ticketId
    try {
      await runTicket(ctx, config, ticketId, deps)
    } catch (error) {
      // runTicket settles its own worker errors on the ticket; only early throws (disabled,
      // missing, or lost the queued->running race) reach here. Record them on tickets that
      // are still queued; never overwrite a ticket another runner already owns.
      if (String(error?.code ?? '') !== 'conflict') {
        try {
          const current = await getTicket(ctx, config, ticketId)
          if (current.state === 'queued') {
            await patchTicket(ctx, config, ticketId, {
              state: 'failed',
              finishedAt: new Date().toISOString(),
              error: String(error?.message ?? error).slice(0, 500),
              history: addHistory(current, 'failed', String(error?.message ?? error).slice(0, 300))
            })
          }
        } catch {}
      }
    } finally {
      runningTicketId = null
      scheduledIds.delete(ticketId)
    }
  })
  runChain = job.then(
    () => undefined,
    () => undefined
  )
  return { id: ticketId, scheduled: true, alreadyScheduled: false }
}

/** Whether a ticket run is currently in flight. */
export function runningTicket() {
  return runningTicketId
}

/** Keep the seen dedupe map bounded: newest N entries by timestamp. */
export function pruneSeen(seen, max = 2000) {
  const entries = Object.entries(seen && typeof seen === 'object' ? seen : {})
  if (entries.length <= max) return seen
  entries.sort((a, b) => String(a[1]).localeCompare(String(b[1])))
  return Object.fromEntries(entries.slice(entries.length - max))
}

/**
 * Startup recovery: tickets left in "running" by a previous DSH process (or a reload that
 * killed the worker) cannot finish, so mark them failed with a clear message. Tickets that
 * are still genuinely scheduled in this process (activeWorkers / runChain) are left alone.
 * Also bounds the seen dedupe map.
 */
export async function recoverTickets(ctx, config = {}) {
  const policy = ticketPolicy(config)
  if (!policy.enabled) return { recovered: [] }
  return serialize(async () => {
    const data = await readState(ctx, config)
    const now = new Date().toISOString()
    const recovered = []
    for (const t of data.tickets) {
      if (t.dryRun === true && t.state === 'queued') {
        t.state = 'skipped'
        t.error = 'dry-run plan; never executed'
        t.updatedAt = now
        t.history = addHistory(t, 'skipped', 'legacy dry-run plan skipped on recovery')
        recovered.push(t.id)
        continue
      }
      if (t.state !== 'running') continue
      if (activeWorkers.has(t.id) || runningTicketId === t.id || scheduledIds.has(t.id)) continue
      t.state = 'failed'
      t.error = 'worker interrupted by DSH restart/reload before finishing; use ticket_retry to run again'
      t.finishedAt = now
      t.updatedAt = now
      t.history = addHistory(t, 'failed', 'interrupted by DSH restart/reload')
      recovered.push(t.id)
    }
    data.seen = pruneSeen(data.seen, 2000)
    await writeState(ctx, config, data)
    return { recovered }
  })
}

/**
 * Pump queued tickets when ticketAutoRun is on (FIFO, one at a time). Called from the
 * 15s interval installed in apply(); also safe to call manually. Without ticketAutoRun,
 * queued tickets wait for ticket_run / the Run button.
 */
export async function pumpTickets(ctx, config = {}) {
  const policy = ticketPolicy(config)
  if (!policy.enabled || !policy.autoRun) return { started: [] }
  if (runningTicketId) return { started: [] }
  const data = await readState(ctx, config)
  const queued = data.tickets
    .filter((t) => t.state === 'queued' && t.dryRun !== true && !scheduledIds.has(t.id))
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
  const next = queued[0]
  if (!next) return { started: [] }
  queueTicketRun(ctx, config, next.id)
  return { started: [next.id] }
}

/** Poll one repo for new ticket triggers (labels / mentions) and enqueue tickets. */
export async function pollTicketRepo(ctx, config = {}, { platform, project }, deps = {}) {
  const policy = ticketPolicy(config)
  if (!policy.enabled) throw new PlatformError('forbidden', 'ticket engine is disabled: set ticketsEnabled=true in the dsh-tracker config')
  // Same owner/repo boundary as ticket creation: project is interpolated into upstream
  // API paths, so a query string, extra segment or unsafe character must be refused before
  // any adapter call. Tools/routes pass strings; reject anything that is not a plain GitHub
  // or Gitee slug.
  if (!['github', 'gitee'].includes(platform) || !validTicketProject(String(project ?? ''))) {
    throw new PlatformError('invalid', 'poll needs platform (github|gitee) and project (owner/repo)')
  }
  const allowedRepos = ticketRepoList(config)
  if (allowedRepos.length > 0 && !allowedRepos.some((r) => r.project === project && (!r.platform || r.platform === platform))) return { created: 0, scanned: 0 }
  const reg = await (deps.getRegistry
    ? deps.getRegistry()
    : import('./tracker.js').then(async ({ buildRegistry, defaultLoadAccounts, policyOf }) =>
        buildRegistry(await (deps.loadAccounts ? deps.loadAccounts() : defaultLoadAccounts(ctx, config)), policyOf(config), { fetchImpl: deps.fetchImpl ?? globalThis.fetch })
      ))
  const adapter = reg.byPlatform(platform)
  const ref = { platform, host: platform === 'github' ? 'github.com' : 'gitee.com', path: project, id: project }
  const issuePage = await adapter.listIssues(ref, { state: 'open', limit: 50 })
  const issues = Array.isArray(issuePage) ? issuePage : (issuePage?.items ?? [])
  let viewer = null
  try {
    viewer = (await adapter.verifyAuth())?.login ?? null
  } catch {}
  const seen = (await readState(ctx, config)).seen
  const created = []
  for (const issue of Array.isArray(issues) ? issues : []) {
    const labelNames = (issue.labels ?? []).map((label) => (typeof label === 'string' ? label : label?.name)).filter(Boolean)
    const matched = labelNames.find((name) => policy.labels.includes(name))
    if (matched) {
      const key = triggerKeyOf({ trigger: 'label', platform, project, number: issue.number, label: matched })
      if (!seen[key]) {
        const result = await createTicket(ctx, config, {
          platform,
          project,
          number: String(issue.number),
          title: '[' + matched + '] ' + issue.title,
          instruction: String(issue.body ?? '').slice(0, 4000),
          trigger: 'label',
          label: matched,
          issueUrl: issue.webUrl,
          author: issue.author?.login ?? '',
          triggerKey: key
        })
        if (!result.replayed) created.push(result.ticket)
        seen[key] = new Date().toISOString()
      }
    }
    if (policy.mentions.length && issue.number) {
      try {
        const commentPage = await adapter.listIssueComments(ref, issue.number, { limit: 50 })
        for (const comment of Array.isArray(commentPage) ? commentPage : (commentPage?.items ?? [])) {
          if (viewer && comment.author?.login === viewer) continue
          const body = String(comment.body ?? '')
          const mentioned = policy.mentions.some((needle) => body.toLowerCase().includes(needle.toLowerCase()))
          if (!mentioned) continue
          const key = triggerKeyOf({ trigger: 'mention', platform, project, number: issue.number, commentId: comment.id })
          if (seen[key]) continue
          const result = await createTicket(ctx, config, {
            platform,
            project,
            number: String(issue.number),
            title: issue.title,
            instruction: body.slice(0, 4000),
            trigger: 'mention',
            commentId: String(comment.id),
            issueUrl: comment.webUrl || issue.webUrl,
            author: comment.author?.login ?? '',
            triggerKey: key
          })
          if (!result.replayed) created.push(result.ticket)
          seen[key] = new Date().toISOString()
        }
      } catch {}
    }
  }
  await serialize(async () => {
    const data = await readState(ctx, config)
    Object.assign(data.seen, seen)
    data.seen = pruneSeen(data.seen, 2000)
    if (data.tickets.length > 500) data.tickets = data.tickets.slice(-500)
    await writeState(ctx, config, data)
  })
  return { created: created.length, tickets: created.map((t) => t.id), scanned: Array.isArray(issues) ? issues.length : 0 }
}

/** Poll every configured repo in ticketRepos. */
export async function pollTicketTriggers(ctx, config = {}, deps = {}) {
  const repos = ticketRepoList(config)
  const results = []
  for (const repo of repos) {
    try {
      results.push({ ...repo, ...(await pollTicketRepo(ctx, config, repo, deps)) })
    } catch (error) {
      results.push({ ...repo, error: String(error?.message ?? error).slice(0, 200) })
    }
  }
  // Aggregate shape mirrors pollTicketRepo so a single-repo and a scan-all poll can be
  // treated the same by the route audit and the tool (created / tickets / scanned plus
  // per-repo detail).
  const tickets = []
  let scanned = 0
  for (const repo of results) {
    if (Array.isArray(repo.tickets)) tickets.push(...repo.tickets)
    if (Number.isFinite(repo.scanned)) scanned += repo.scanned
  }
  return { created: tickets.length, tickets, scanned, repos: results }
}
