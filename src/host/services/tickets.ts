/** M2 ticket engine: triggers → durable queue → per-ticket worker session → result comment / draft PR. */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { PlatformError } from '../platforms/errors.ts'
import { runAsAgent, writeAllowed } from './writegateway.ts'
import { appendAudit } from './governance.ts'
import { policyOf, buildRegistry, defaultLoadAccounts } from './policy.ts'
import {
  worktreesRoot,
  serialize,
  readState,
  writeState,
  getTicket,
  createTicket,
  patchTicket,
  patchTicketEvent,
  appendEvent,
  triggerKeyOf,
  addHistory
} from './ticket-store.ts'
import { ticketPolicy, ticketRepoList, validTicketProject, ticketHost, safeBaseRef } from '../domain/ticket-policy.ts'
import { PLATFORM_IDS } from '../../shared/platforms-meta.ts'
import type { PlatformAdapter } from '../../shared/contracts.ts'
import { commentOnIssueAction, createPullAction } from './platform-actions.ts'
import { resolveExecution, type ResolvedExecution } from './execution-context.ts'
import { execOnHost } from './remote-command.ts'
import { anydevResolve } from './anydev-link.ts'
import { ensureRouter, formatHelpMessage, parseHelpMessage } from './router.ts'
import { reviewStateOf } from './pr-reflow.ts'
import {
  acquireInstanceLease,
  assertInstanceOwner,
  instanceLeaseHeldByOther,
  leaseIsStale,
  newWorkerLease,
  WORKER_LEASE_TTL_MS
} from './state-lease.ts'
import {
  actionDeps,
  archiveWorkerSession,
  commitWorktree,
  defaultBranchOf,
  lastAssistantText,
  needsApproval,
  resolveTicketRepo,
  runGit,
  runVerifyCommand,
  startWorkerSession,
  waitForTicketChecks,
  waitForTurnEnd
} from './ticket-runner.ts'

export {
  ticketsFile,
  listTickets,
  getTicket,
  createTicket,
  triggerKeyOf,
  patchTicket,
  patchTicketEvent,
  appendEvent,
  addHistory,
  validateDependsOn,
  reworkTicket,
  createEpic,
  listEpics,
  getEpic,
  epicProgress,
  recordEpicDecision,
  epicSummary
} from './ticket-store.ts'
export { TICKET_STATES, TICKET_TRIGGERS, ticketPolicy, ticketRepoList, validTicketProject } from '../domain/ticket-policy.ts'
export { approveTicket, buildWorkerPrompt, lastAssistantText, needsApproval, resolveTicketRepo } from './ticket-runner.ts'

const GIT_TIMEOUT = 30000

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Parse anydev's expectedStopTime ('YYYY-MM-DD HH:MM:SS' in Asia/Shanghai, or ISO) to epoch ms; null when absent/invalid. */
function stopTimeMs(value: string | undefined): number | null {
  if (!value) return null
  const text = String(value).trim()
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text) ? text.replace(' ', 'T') + '+08:00' : text
  const t = Date.parse(normalized)
  return Number.isFinite(t) ? t : null
}

/** Wait for a blocking help request to be answered (or the ticket cancelled / timeout). */
async function waitForHelpAnswer(
  ctx: any,
  config: any,
  id: string,
  { timeoutMs, signal }: { timeoutMs: number; signal?: AbortSignal }
): Promise<{ cancelled: boolean; answer?: string; timedOut?: boolean; offline?: boolean }> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const cur: any = await getTicket(ctx, config, id)
    if (cur.state === 'cancelled') return { cancelled: true }
    if (cur.state === 'failed' || cur.state === 'skipped') return { cancelled: false, offline: true }
    const answer =
      cur.help && cur.help.status === 'waiting' && cur.help.answer && typeof cur.help.answer.text === 'string'
        ? String(cur.help.answer.text)
        : ''
    if (answer) return { cancelled: false, answer }
    if (signal?.aborted) return { cancelled: true }
    await sleep(500)
  }
  return { cancelled: false, timedOut: true }
}

/** Remote (anydev) execution helpers: run git / shell commands on the bound execution host. */
function quoteForShell(arg: string): string {
  return "'" + String(arg).replace(/'/g, "'\\''") + "'"
}

async function runGitOnHost(
  ctx: any,
  resolved: ResolvedExecution,
  dir: string | undefined,
  args: string[],
  options: { timeout?: number; signal?: AbortSignal } = {}
): Promise<string> {
  const res = await execOnHost(ctx, resolved, ['git', ...args], {
    cwd: dir ?? resolved.cwd,
    timeoutMs: options.timeout ?? GIT_TIMEOUT,
    signal: options.signal
  })
  return res.stdout
}

async function runShellOnHost(
  ctx: any,
  resolved: ResolvedExecution,
  dir: string,
  command: string,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<{ ok: boolean; exitCode: number | null; output: string; reason?: string }> {
  try {
    const res = await execOnHost(ctx, resolved, ['bash', '-lc', 'cd ' + quoteForShell(dir) + ' && ' + command], {
      cwd: resolved.cwd,
      timeoutMs,
      signal
    })
    return { ok: true, exitCode: res.exitCode, output: (res.stdout + res.stderr).slice(-1200) }
  } catch (error: any) {
    return { ok: false, exitCode: null, output: String(error?.message ?? error).slice(-1200), reason: 'remote command failed' }
  }
}

/** Prepare a worktree on the anydev execution host. The git repo there must already contain the project. */
async function prepareRemoteWorktree(ctx: any, config: any, resolved: ResolvedExecution, ticket: any, signal?: AbortSignal): Promise<any> {
  const repoDir = ticket.execution?.cwd || resolved.cwd || '/root'
  // Make sure the repo exists and is a git checkout on the host.
  const isRepo = await runGitOnHost(ctx, resolved, repoDir, ['rev-parse', '--is-inside-work-tree'], { signal }).catch(() => '')
  if (String(isRepo).trim() !== 'true') {
    throw new PlatformError(
      'unavailable',
      'remote directory ' + repoDir + ' is not a git worktree on ' + resolved.execHandle + '; clone or checkout the project there first'
    )
  }
  const overrideBranch = typeof ticket.execution?.baseBranch === 'string' ? ticket.execution.baseBranch : ''
  const baseBranch =
    overrideBranch ||
    (await runGitOnHost(ctx, resolved, repoDir, ['branch', '--show-current'], { signal }).catch(() => '')).trim() ||
    'main'
  // Informational: uncommitted work in the main checkout is NOT included in the worktree (it starts from the branch HEAD).
  const dirtyMd = (await runGitOnHost(ctx, resolved, repoDir, ['status', '--porcelain'], { signal }).catch(() => '')).trim()
  if (dirtyMd) {
    const dirtyCount = dirtyMd.split('\n').filter(Boolean).length
    await patchTicket(ctx, config, ticket.id, {
      history: addHistory(
        ticket,
        ticket.state,
        'info: main checkout has ' +
          dirtyCount +
          ' uncommitted file(s); the ticket worktree starts from ' +
          baseBranch +
          ' HEAD and excludes them'
      )
    })
  }
  try {
    await runGitOnHost(ctx, resolved, repoDir, ['fetch', 'origin', baseBranch], { timeout: 120000, signal })
  } catch {}
  const baseSha = (await runGitOnHost(ctx, resolved, repoDir, ['rev-parse', baseBranch], { signal })).trim()
  const branch = 'ticket/' + ticket.id
  const worktreePath = path.posix.join(repoDir, '.dsh-worktrees', ticket.id)
  await runGitOnHost(ctx, resolved, repoDir, ['worktree', 'remove', '--force', worktreePath], { signal }).catch(() => {})
  await runGitOnHost(ctx, resolved, repoDir, ['branch', '-D', branch], { signal }).catch(() => {})
  await runGitOnHost(ctx, resolved, repoDir, ['worktree', 'add', '-b', branch, worktreePath, baseBranch], { timeout: 60000, signal })
  return { path: worktreePath, branch, baseBranch, baseSha, baseSource: 'remote ' + baseBranch, repoDir, remote: true }
}

async function commitWorktreeOnHost(
  ctx: any,
  resolved: ResolvedExecution,
  worktree: any,
  ticket: any,
  signal?: AbortSignal
): Promise<{ changes: boolean; commits: number; stat: string; headSha?: string }> {
  const status = await runGitOnHost(ctx, resolved, worktree.path, ['status', '--porcelain'], { signal })
  if (status.trim()) {
    await runGitOnHost(ctx, resolved, worktree.path, ['add', '-A'], { signal })
    const message = 'chore(ticket): ' + ticket.title.slice(0, 120) + ' [' + ticket.id + ']'
    await runGitOnHost(
      ctx,
      resolved,
      worktree.path,
      ['-c', 'user.name=dsh-tracker', '-c', 'user.email=dsh-tracker@localhost', 'commit', '-q', '-m', message],
      { signal }
    )
  }
  const countText = await runGitOnHost(ctx, resolved, worktree.path, ['rev-list', '--count', worktree.baseSha + '..HEAD'], { signal })
  const count = Number(countText.trim()) || 0
  const stat = (await runGitOnHost(ctx, resolved, worktree.path, ['diff', '--stat', worktree.baseSha + '..HEAD'], { signal })).trim()
  let headSha: string | undefined
  try {
    headSha = (await runGitOnHost(ctx, resolved, worktree.path, ['rev-parse', 'HEAD'], { signal })).trim()
  } catch {}
  return { changes: status.trim() !== '', commits: count, stat: stat.slice(-2000), ...(headSha ? { headSha } : {}) }
}

async function removeRemoteWorktree(ctx: any, resolved: ResolvedExecution, worktree: any): Promise<void> {
  if (!worktree || !worktree.remote) return
  try {
    await runGitOnHost(ctx, resolved, worktree.repoDir, ['worktree', 'remove', '--force', worktree.path])
  } catch {}
  try {
    await runGitOnHost(ctx, resolved, worktree.repoDir, ['branch', '-D', worktree.branch])
  } catch {}
  try {
    await runGitOnHost(ctx, resolved, worktree.repoDir, ['worktree', 'prune'])
  } catch {}
}

/** Clean a ticket worktree whether it lives locally or on the anydev execution host. */
async function cleanupTicketWorktree(ctx: any, resolved: ResolvedExecution | null, worktree: any): Promise<void> {
  if (!worktree) return
  if (resolved && resolved.backend === 'anydev' && worktree.remote) return removeRemoteWorktree(ctx, resolved, worktree)
  try {
    await runGit(worktree.repoDir, ['worktree', 'remove', '--force', worktree.path])
  } catch {}
  try {
    await runGit(worktree.repoDir, ['branch', '-D', worktree.branch])
  } catch {}
}

/** Live worker agents by ticket id, used to cancel a running ticket. */
const activeWorkers = new Map<string, any>()

/** Read the durable ticket state without throwing: used to detect a cancel during finalization. */
async function isTicketCancelled(ctx: any, config: any, id: string): Promise<boolean> {
  try {
    return (await getTicket(ctx, config, id)).state === 'cancelled'
  } catch {
    return false
  }
}

/** Cancel a running ticket: abort its worker session turn; the runner settles it as cancelled. */
export async function cancelTicket(ctx: any, config: any = {}, id: string): Promise<any> {
  // The check-and-set runs under the store lock so a concurrent finalize cannot be
  // overwritten: if the runner settled the ticket first (done/failed), cancel is a no-op.
  const result = await serialize(async () => {
    const data = await readState(ctx, config)
    const index = data.tickets.findIndex((t) => t.id === String(id ?? ''))
    if (index < 0) throw new PlatformError('not_found', 'ticket not found: ' + String(id ?? ''))
    const ticket = data.tickets[index]
    if (['done', 'failed', 'cancelled', 'skipped'].includes(ticket.state)) return ticket
    const now = new Date().toISOString()
    const next = {
      ...ticket,
      state: 'cancelled',
      cancelledAt: now,
      updatedAt: now,
      history: addHistory(ticket, 'cancelled', 'cancelled by request')
    }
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
export async function retryTicket(ctx: any, config: any = {}, id: string): Promise<any> {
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
      // A retry is a new run: a mention-triggered (untrusted) ticket must be approved again.
      ...(ticket.trigger === 'mention' ? { approved: false, requiresApproval: true, approvedAt: null } : {}),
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
/**
 * Worker-initiated help: record a structured help request on the ticket and move it to
 * waiting_input. If the Router is enabled and resolvable, send the formatted [HELP] message to
 * it with session_send_message's underlying sessionController.prompt (mode 'queue' so the Router
 * picks it up on its next step). Never throws into the worker's turn: returns an outcome object.
 */
export async function requestHelp(
  ctx: any,
  config: any = {},
  id: string,
  input: { question?: string; options?: string[]; blocking?: boolean; context?: string; sessionId?: string } = {}
): Promise<{ ticket: any; help: any; routed: boolean; routerSessionId?: string; error?: string }> {
  const ticket = await getTicket(ctx, config, id)
  const question = String(input.question ?? '')
    .trim()
    .slice(0, 600)
  if (!question) throw new PlatformError('invalid', 'question is required for ticket_help')
  if (!ticket.sessionId) throw new PlatformError('conflict', 'ticket ' + id + ' has no running worker session to ask for help')
  const blocking = input.blocking !== false
  const help = {
    question,
    ...(Array.isArray(input.options) && input.options.length
      ? { options: input.options.map((o) => String(o).slice(0, 200)).slice(0, 8) }
      : {}),
    blocking,
    ...(input.context ? { context: String(input.context).slice(0, 800) } : {}),
    at: new Date().toISOString(),
    // A non-blocking request is only noted: the worker keeps going and the ticket stays running.
    status: blocking ? 'waiting' : 'noted'
  }
  const now = new Date().toISOString()
  await patchTicketEvent(
    ctx,
    config,
    ticket.id,
    {
      ...(blocking ? { state: 'waiting_input', waitingSince: now } : {}),
      help,
      history: addHistory(ticket, blocking ? 'waiting_input' : ticket.state, 'worker asked for help: ' + question.slice(0, 200))
    },
    blocking ? 'help_requested' : 'help_noted',
    { question: question.slice(0, 200), blocking }
  )
  // Human attention: notify the lead session (deduped, best-effort) before routing to the Router.
  try {
    const { notifyHuman } = await import('./notify.ts')
    await notifyHuman(ctx, config, {
      kind: 'help',
      ticketId: ticket.id,
      title: ticket.title,
      text:
        '工单 ' +
        ticket.id +
        '（' +
        ticket.title +
        '）请求帮助：' +
        question +
        (help.options ? '\n选项: ' + help.options.join(' / ') : '') +
        (blocking ? '\n状态: waiting_input（阻塞）' : '\n状态: 仅记录（非阻塞）'),
      signature: ticket.id + ':' + help.at
    })
  } catch {}
  // Route to the Router session when enabled (best-effort; help is still recorded if routing fails).
  let routed = false
  let routerSessionId: string | undefined
  let routeError: string | undefined
  try {
    routerSessionId = await ensureRouter(ctx, config)
    if (routerSessionId) {
      const controller = typeof ctx?.get === 'function' ? ctx.get('sessionController') : ctx?.sessionController
      const message = formatHelpMessage({ ticketId: ticket.id, question, options: help.options, blocking, context: input.context })
      await controller.prompt(
        {
          requestId: 'help-' + ticket.id + '-' + Date.now(),
          sessionId: routerSessionId,
          mode: 'queue',
          content: [{ type: 'text', text: message }]
        },
        new AbortController().signal
      )
      routed = true
      await patchTicket(ctx, config, ticket.id, { help: { ...help, routerSessionId } })
    }
  } catch (error: any) {
    routeError = String(error?.message ?? error).slice(0, 200)
  }
  const fresh = await getTicket(ctx, config, ticket.id)
  return {
    ticket: fresh,
    help: fresh.help ?? help,
    routed,
    ...(routerSessionId ? { routerSessionId } : {}),
    ...(routeError ? { error: routeError } : {})
  }
}

/**
 * Answer a waiting ticket: record the answer and steer it into the worker session. The running
 * runTicket loop (waiting in waiting_input) picks the answer up, flips back to running and
 * continues. Works for both a human answer and a Router answer.
 */
export async function answerHelp(
  ctx: any,
  config: any = {},
  id: string,
  text: string,
  opts: { by?: string } = {}
): Promise<{ ticket: any; steered: boolean }> {
  const ticket = await getTicket(ctx, config, id)
  const answer = String(text ?? '')
    .trim()
    .slice(0, 4000)
  if (!answer) throw new PlatformError('invalid', 'answer text is required')
  if (ticket.state !== 'waiting_input') {
    throw new PlatformError(
      'conflict',
      'ticket ' + id + ' is ' + ticket.state + ', not waiting_input; use ticket_message to steer a running worker'
    )
  }
  const now = new Date().toISOString()
  // Keep status 'waiting' until the runTicket wait loop consumes the answer (it flips to 'answered').
  const help = { ...(ticket.help || {}), answer: { text: answer, by: opts.by || 'human', at: now } }
  await patchTicketEvent(
    ctx,
    config,
    ticket.id,
    {
      help,
      history: addHistory(ticket, 'waiting_input', 'help answered by ' + (opts.by || 'human') + ': ' + answer.slice(0, 200))
    },
    'help_answered',
    { by: opts.by || 'human' }
  )
  return { ticket, steered: true }
}

export async function runTicket(ctx: any, config: any = {}, id: string, deps: any = {}): Promise<any> {
  const policy = ticketPolicy(config)
  if (!policy.enabled) throw new PlatformError('forbidden', 'ticket engine is disabled: set ticketsEnabled=true in the dsh-tracker config')
  // The engine is a write path: a worker edits files and may push/comment. It obeys the
  // same writeEnabled + allowRepos gate as every other write, independent of the caller.
  const gov = policyOf(config)
  const queued = await getTicket(ctx, config, id)
  if (needsApproval(queued)) {
    throw new PlatformError(
      'forbidden',
      'mention-triggered ticket ' +
        queued.id +
        ' needs explicit approval: run it with ticket_run (or the UI Run button) — untrusted comment text never auto-starts a worker'
    )
  }
  if (!writeAllowed(gov, queued.project)) {
    throw new PlatformError(
      'forbidden',
      gov.writeEnabled
        ? `project ${queued.project} is not in allowRepos`
        : 'writes are disabled: set writeEnabled=true in the plugin config',
      {
        platform: queued.platform
      }
    )
  }
  // Single-writer safety: refuse to start a worker when another live DSH instance owns this stateDir.
  await assertInstanceOwner(ctx, config)
  // queued -> running must be one atomic compare-and-set: two callers racing on the same
  // ticket must not both start a worker; the loser gets conflict with no side effects.
  let ticket: any = await serialize(async () => {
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
  const signal: AbortSignal | undefined = deps.signal
  let worktree: any = null
  let worker: any = null
  let resolvedExecution: ResolvedExecution | null = null
  try {
    resolvedExecution = await resolveExecution(ctx, ticket)
    let baseBranch: string
    let baseFetchWarning: string | null = null
    let localWorktreeWarning: string | null = null
    const reworkActive = !!(ticket.rework && ticket.rework.active === true)
    if (reworkActive) {
      // Rework: continue on the previous round's worktree/branch — never reset it.
      if (!ticket.worktree || !ticket.worktree.path || !ticket.worktree.branch) {
        throw new PlatformError('conflict', 'ticket ' + ticket.id + ' has no worktree to rework; create a new ticket instead')
      }
      worktree = ticket.worktree
      baseBranch = worktree.baseBranch || ticket.execution?.baseBranch || 'main'
      if (resolvedExecution.backend !== 'anydev') {
        try {
          await fs.stat(worktree.path)
        } catch {
          throw new PlatformError('conflict', 'worktree ' + worktree.path + ' no longer exists; cannot rework this ticket')
        }
      }
      ticket = await patchTicketEvent(
        ctx,
        config,
        ticket.id,
        {
          history: addHistory(ticket, 'running', 'rework round on existing worktree ' + worktree.path)
        },
        'rework_started',
        { reason: ticket.rework?.reason ?? null }
      )
    } else if (resolvedExecution.backend === 'anydev') {
      // Re-validate the anydev environment right before starting: the resolve snapshot taken at
      // create time may be stale. A missing/stopped environment fails explicitly (never local).
      const check = await anydevResolve(ctx, { envId: resolvedExecution.envId, execHandle: resolvedExecution.execHandle })
      const now = new Date().toISOString()
      let liveWarning: string | undefined
      if (check.found && check.env) {
        if (check.env.status && check.env.status !== 'running') {
          throw new PlatformError(
            'conflict',
            'anydev environment ' + check.env.envId + ' is ' + check.env.status + ', not running (ticket will not fall back to local)'
          )
        }
        const stop = stopTimeMs(check.env.expectedStopTime)
        if (stop !== null && stop - Date.now() < 30 * 60 * 1000) {
          liveWarning = 'anydev environment ' + check.env.envId + ' auto-sleep deadline is near (' + check.env.expectedStopTime + ')'
        }
      } else if (check.reason) {
        // The environment could not be resolved (unauthenticated / route missing / unknown env):
        // record the reason but continue — execHost registration below is the authoritative gate.
        liveWarning = 'anydev resolve: ' + check.reason
      }
      // Remote execution: the worker runs its file/shell tools on the anydev host. The local
      // machine keeps ticket state, session control and model calls only.
      worktree = await prepareRemoteWorktree(ctx, config, resolvedExecution, ticket, signal)
      baseBranch = worktree.baseBranch
      ticket = await patchTicket(ctx, config, ticket.id, {
        worktree,
        execution: {
          ...(ticket.execution || {}),
          backend: 'anydev',
          execHandle: resolvedExecution.execHandle,
          envId: resolvedExecution.envId,
          cwd: resolvedExecution.cwd,
          ...(check.found && check.env
            ? {
                envStatus: check.env.status || undefined,
                ...(check.env.expectedStopTime ? { expectedStopTime: check.env.expectedStopTime } : {}),
                resolvedAt: now
              }
            : { resolvedAt: now })
        },
        history: addHistory(
          ticket,
          'running',
          'remote worktree ' + worktree.branch + ' @ ' + String(worktree.baseSha).slice(0, 10) + ' on ' + resolvedExecution.execHandle
        )
      })
      if (liveWarning) {
        ticket = await patchTicket(ctx, config, ticket.id, {
          history: addHistory(ticket, 'running', 'warning: ' + liveWarning.slice(0, 300))
        })
      }
    } else {
      const repo = await resolveTicketRepo(ctx, config, ticket)
      baseBranch = await defaultBranchOf(repo.dir)
      // Start from the freshest base: fetch it before reading the SHA so a stale local main
      // never becomes the worktree base. No remote/unreachable origin is fine — then local is used.
      let baseFetched = false
      try {
        await runGit(repo.dir, ['fetch', 'origin', baseBranch], { timeout: 120000 })
        baseFetched = true
      } catch (error: any) {
        baseFetchWarning = 'base fetch failed (using local ' + baseBranch + '): ' + String(error?.message ?? error).slice(0, 200)
      }
      let baseSha = (await runGit(repo.dir, ['rev-parse', baseBranch])).trim()
      let baseRef = baseBranch
      let baseSource = 'local '
      if (baseFetched) {
        try {
          baseSha = (await runGit(repo.dir, ['rev-parse', 'origin/' + baseBranch])).trim()
          baseRef = 'origin/' + baseBranch
          baseSource = 'origin/'
        } catch {}
      }
      // Explicit start-from (#7): a safe, optional ref on the ticket wins over the default base.
      // An unsafe or unresolvable ref falls back to the default and records a warning.
      let baseRefWarning: string | null = null
      const explicitRef = safeBaseRef(ticket.baseRef)
      if (ticket.baseRef !== undefined && ticket.baseRef !== null && ticket.baseRef !== '' && !explicitRef) {
        baseRefWarning = 'baseRef ignored: not a safe ref (' + String(ticket.baseRef).slice(0, 80) + ')'
      } else if (explicitRef) {
        try {
          const sha = (await runGit(repo.dir, ['rev-parse', '--verify', explicitRef + '^{commit}'])).trim()
          if (!sha) throw new Error('empty sha')
          baseSha = sha
          baseRef = explicitRef
          baseSource = 'baseRef:'
        } catch (error: any) {
          baseRefWarning =
            'baseRef ' + explicitRef + ' could not be resolved, using ' + baseRef + ': ' + String(error?.message ?? error).slice(0, 150)
        }
      }
      const warningParts = [baseFetchWarning, baseRefWarning].filter(Boolean)
      localWorktreeWarning = warningParts.join('; ') || null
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
      await runGit(repo.dir, ['worktree', 'add', '-b', branch, worktreePath, baseRef], { timeout: 60000 })
      worktree = { path: worktreePath, branch, baseBranch, baseSha, baseRef, baseSource, baseFetched, repoDir: repo.dir }
      ticket = await patchTicket(ctx, config, ticket.id, {
        worktree,
        ...(localWorktreeWarning ? { warning: localWorktreeWarning } : {}),
        history: addHistory(ticket, 'running', 'worktree ' + branch + ' @ ' + baseSha.slice(0, 10) + ' (' + baseSource + baseRef + ')')
      })
    } // end local placement branch
    // Optional: rebase the fresh worktree onto the latest base before the worker starts. Off by
    // default; a conflict aborts the rebase and only records a warning (never fails the ticket).
    if (policy.rebaseBeforeRun && worktree && !reworkActive) {
      const target = worktree.baseRef || 'origin/' + (worktree.baseBranch || baseBranch || 'main')
      try {
        if (resolvedExecution.backend === 'anydev')
          await runGitOnHost(ctx, resolvedExecution, worktree.path, ['rebase', target], { signal })
        else await runGit(worktree.path, ['rebase', target])
        ticket = await patchTicketEvent(
          ctx,
          config,
          ticket.id,
          { history: addHistory(ticket, 'running', 'rebased onto ' + target) },
          'rebased',
          { target }
        )
      } catch (error: any) {
        try {
          if (resolvedExecution.backend === 'anydev')
            await runGitOnHost(ctx, resolvedExecution, worktree.path, ['rebase', '--abort'], { signal }).catch(() => {})
          else await runGit(worktree.path, ['rebase', '--abort']).catch(() => {})
        } catch {}
        ticket = await patchTicket(ctx, config, ticket.id, {
          history: addHistory(
            ticket,
            'running',
            'rebase onto ' + target + ' skipped (conflict): ' + String(error?.message ?? error).slice(0, 160)
          )
        })
      }
    }
    // A cancel can land after queued->running but before the worker session exists.
    if (await isTicketCancelled(ctx, config, ticket.id)) {
      try {
        await cleanupTicketWorktree(ctx, resolvedExecution, worktree)
      } catch {}
      return patchTicket(ctx, config, ticket.id, {
        state: 'cancelled',
        history: addHistory(ticket, 'cancelled', 'cancelled before worker start')
      })
    }

    worker = await startWorkerSession(ctx, config, ticket, worktree, signal, resolvedExecution ?? undefined)
    activeWorkers.set(ticket.id, worker.agent)
    ticket = await patchTicketEvent(
      ctx,
      config,
      ticket.id,
      {
        sessionId: worker.sessionId,
        workerSandbox: worker.workerSandbox,
        lease: newWorkerLease(),
        ...(reworkActive ? { rework: { ...(ticket.rework || {}), active: false } } : {}),
        rounds: [
          ...(Array.isArray(ticket.rounds) ? ticket.rounds : []),
          {
            at: new Date().toISOString(),
            attempt: ticket.attempts,
            kind: reworkActive ? 'rework' : 'initial',
            worktreePath: worktree?.path ?? null,
            reason: reworkActive ? (ticket.rework?.reason ?? null) : null
          }
        ],
        history: addHistory(
          ticket,
          'running',
          'worker session ' +
            worker.sessionId +
            (worker.workerSandbox === 'workspace-write'
              ? ' (workspace-write sandbox)'
              : worker.workerSandbox === 'danger-full-access'
                ? ' (danger-full-access, unsandboxed container)'
                : '')
        )
      },
      reworkActive ? 'rework_worker_started' : 'worker_started',
      { sessionId: worker.sessionId, sandbox: worker.workerSandbox }
    )
    const sessionCtrl = typeof ctx?.get === 'function' ? ctx.get('sessionController') : ctx?.sessionController
    let waited: any = null
    let startSeq = worker.startSeq
    for (;;) {
      waited = await waitForTurnEnd(worker.agent, startSeq, {
        timeoutMs: policy.timeoutMs,
        signal,
        isCancelled: async () => {
          try {
            const current = await getTicket(ctx, config, ticket.id)
            // Keep the worker lease fresh while the turn is alive.
            if (current.lease && current.lease.instanceId === newWorkerLease().instanceId) {
              await patchTicket(ctx, config, ticket.id, { lease: { ...current.lease, heartbeatAt: new Date().toISOString() } }).catch(
                () => {}
              )
            }
            return current.state === 'cancelled'
          } catch {
            return false
          }
        },
        isWaitingHelp: async () => {
          try {
            const current = await getTicket(ctx, config, ticket.id)
            return current.state === 'waiting_input' && current.help && current.help.status === 'waiting' && current.help.blocking !== false
          } catch {
            return false
          }
        }
      })
      if (waited.cancelled) break
      const reasonKind = String(waited.turnEnd?.kind ?? 'completed')
      if (!waited.waitingHelp && reasonKind !== 'completed') {
        const detail = String(waited.turnEnd?.message ?? waited.turnEnd?.error ?? '').slice(0, 300)
        throw new PlatformError('unavailable', 'worker turn ended with ' + reasonKind + (detail ? ': ' + detail : ''))
      }
      // A worker that asked for help ends its turn and waits for the answer to be steered back.
      const cur: any = await getTicket(ctx, config, ticket.id)
      let help: any = cur.help && cur.help.status === 'waiting' ? cur.help : null
      if (!help) {
        const parsed = parseHelpMessage(lastAssistantText(waited.events))
        if (parsed && parsed.ticket === ticket.id && parsed.blocking !== false) {
          const routerId = await ensureRouter(ctx, config).catch(() => '')
          help = {
            question: parsed.question,
            options: parsed.options,
            blocking: true,
            at: new Date().toISOString(),
            status: 'waiting',
            ...(routerId ? { routerSessionId: routerId } : {})
          }
          await patchTicket(ctx, config, ticket.id, {
            state: 'waiting_input',
            waitingSince: help.at,
            help,
            history: addHistory(cur, 'waiting_input', 'worker asked for help: ' + parsed.question.slice(0, 200))
          })
        }
      }
      if (!help) break
      // Enter waiting_input (if not already) and wait for an answer / cancel / timeout.
      const pendingCur: any = await getTicket(ctx, config, ticket.id)
      if (pendingCur.state !== 'waiting_input') {
        await patchTicket(ctx, config, ticket.id, { state: 'waiting_input', waitingSince: new Date().toISOString() })
      }
      // Wait for an answer using the help timeout (independent of the worker turn timeout).
      let ans: any
      for (;;) {
        ans = await waitForHelpAnswer(ctx, config, ticket.id, { timeoutMs: policy.helpTimeoutSec * 1000, signal })
        if (!ans.timedOut || policy.helpTimeoutAction === 'stay') {
          if (ans.timedOut) {
            // 'stay': keep waiting (refresh the ticket history once per timeout window).
            await patchTicket(ctx, config, ticket.id, {
              history: addHistory(pendingCur, 'waiting_input', 'help still waiting after ' + policy.helpTimeoutSec + 's')
            })
            continue
          }
          break
        }
        if (policy.helpTimeoutAction === 'cancel') {
          const current: any = await getTicket(ctx, config, ticket.id)
          await patchTicket(ctx, config, ticket.id, {
            state: 'cancelled',
            help: { ...(current.help || {}), status: 'timed_out' },
            history: addHistory(current, 'cancelled', 'help answer timed out after ' + policy.helpTimeoutSec + 's')
          })
          return getTicket(ctx, config, ticket.id)
        }
        throw new PlatformError('unavailable', 'worker waiting for help answer timed out after ' + policy.helpTimeoutSec + 's')
      }
      if (ans.cancelled) {
        waited = { ...waited, cancelled: true }
        break
      }
      if (ans.offline) {
        // The ticket was settled elsewhere (e.g. DSH reload recovery marked it failed); do not overwrite.
        return getTicket(ctx, config, ticket.id)
      }
      const answerText = String(ans.answer ?? '')
      await patchTicket(ctx, config, ticket.id, {
        state: 'running',
        help: { ...(pendingCur.help || help || {}), status: 'answered', answeredAt: new Date().toISOString() },
        history: addHistory(pendingCur, 'running', 'help answered, steering worker: ' + answerText.slice(0, 200))
      })
      // Steer the answer back into the worker session (mode steer; it is waiting for input).
      try {
        await sessionCtrl.prompt(
          {
            requestId: 'ticket-help-answer-' + ticket.id + '-' + Date.now(),
            sessionId: worker.sessionId,
            mode: 'steer',
            content: [{ type: 'text', text: answerText }]
          },
          new AbortController().signal
        )
      } catch (error: any) {
        throw new PlatformError('unavailable', 'could not steer help answer to worker: ' + String(error?.message ?? error).slice(0, 200))
      }
      startSeq = Number(worker.agent?.session?.seq ?? 0) || 0
      // Continue waiting for the worker's next turn (it was steered with the answer).
    }
    if (waited && waited.cancelled) {
      try {
        worker.agent.cancel?.({ kind: 'user' })
      } catch {}
      try {
        await cleanupTicketWorktree(ctx, resolvedExecution, worktree)
      } catch {}
      const current: any = await getTicket(ctx, config, ticket.id)
      if (current.state === 'failed' || current.state === 'done' || current.state === 'cancelled') return current
      await patchTicket(ctx, config, ticket.id, {
        state: 'cancelled',
        history: addHistory(current, 'cancelled', 'cancelled while running')
      })
      return getTicket(ctx, config, ticket.id)
    }
    // A cancel can land after the turn ended but before the engine commits/pushes. Re-check
    // the durable ticket state at the side-effect boundaries so a cancelled ticket is never
    // pushed or overwritten to done.
    const isCancelled = async (): Promise<boolean> => {
      try {
        return (await getTicket(ctx, config, ticket.id)).state === 'cancelled'
      } catch {
        return false
      }
    }
    const settleCancelled = async (note: string): Promise<any> => {
      try {
        worker?.agent?.cancel?.({ kind: 'user' })
      } catch {}
      try {
        await cleanupTicketWorktree(ctx, resolvedExecution, worktree)
      } catch {}
      const current: any = await getTicket(ctx, config, ticket.id)
      return patchTicket(ctx, config, ticket.id, { state: 'cancelled', lease: null, history: addHistory(current, 'cancelled', note) })
    }
    if (await isCancelled()) return await settleCancelled('cancelled while finalizing')
    let summary = lastAssistantText(waited.events)
    if (!summary) summary = '(worker finished without assistant text)'
    ticket = await patchTicket(ctx, config, ticket.id, { summary: summary.slice(0, 12000) })

    // Optional pre-commit acceptance gate (#6): run the configured command inside the ticket
    // worktree before the engine commits. A failure stops BEFORE any commit/push/PR/comment.
    if (policy.verifyCommand) {
      let verdict: any
      if (resolvedExecution && resolvedExecution.backend === 'anydev') {
        const res = await runShellOnHost(
          ctx,
          resolvedExecution,
          worktree.path,
          policy.verifyCommand,
          policy.verifyTimeoutSec * 1000,
          signal
        )
        verdict = res.ok
          ? { ok: true, exitCode: res.exitCode, output: res.output, reason: 'passed' }
          : { ok: false, exitCode: res.exitCode, output: res.output, reason: res.reason || 'exit ' + (res.exitCode ?? '?') }
      } else {
        verdict = await runVerifyCommand(worktree.path, policy.verifyCommand, policy.verifyTimeoutSec)
      }
      ticket = await patchTicket(ctx, config, ticket.id, {
        verification: { ...verdict, at: new Date().toISOString(), command: policy.verifyCommand },
        history: addHistory(ticket, 'running', 'verify ' + (verdict.ok ? 'passed' : 'failed') + ': ' + policy.verifyCommand)
      })
      if (!verdict.ok) {
        throw new PlatformError('conflict', 'pre-commit verification failed (' + verdict.reason + '): ' + verdict.output.slice(0, 300))
      }
    }

    const work =
      resolvedExecution && resolvedExecution.backend === 'anydev'
        ? await commitWorktreeOnHost(ctx, resolvedExecution, worktree, ticket, signal)
        : await commitWorktree(worktree, ticket)
    if (work.headSha) worktree = { ...(worktree || {}), headSha: work.headSha }
    ticket = await patchTicketEvent(
      ctx,
      config,
      ticket.id,
      {
        ...(work.headSha ? { worktree } : {}),
        changes: work.changes,
        commits: work.commits,
        diffStat: work.stat,
        history: addHistory(ticket, 'running', 'worker finished: ' + work.commits + ' commit(s)')
      },
      'worker_committed',
      { commits: work.commits, headSha: work.headSha ?? null }
    )
    if (await isCancelled()) return await settleCancelled('cancelled before push/PR; worktree discarded')

    let pr: any = null
    let prWarning: string | null = null
    // dryRun: no upstream writes at all — autoPr must not push or open a PR, and the result
    // comment must not be posted. Local worktree/commit still happen; nothing leaves the machine.
    const canWrite = writeAllowed(gov, ticket.project) && gov.dryRun !== true
    if (work.commits > 0 && policy.autoPr && !ticket.prNumber) {
      if (!canWrite) {
        prWarning =
          gov.dryRun === true
            ? 'autoPr skipped: dryRun is on (no push, no PR)'
            : 'autoPr skipped: writeEnabled is off or the repo is not in allowRepos'
      } else {
        try {
          try {
            if (resolvedExecution && resolvedExecution.backend === 'anydev')
              await runGitOnHost(ctx, resolvedExecution, worktree.path, ['push', '-u', 'origin', worktree.branch], {
                timeout: 120000,
                signal
              })
            else await runGit(worktree.path, ['push', '-u', 'origin', worktree.branch], { timeout: 120000 })
            await appendAudit(ctx, config, {
              action: 'ticket.push',
              platform: ticket.platform,
              project: ticket.project,
              number: ticket.number ?? null,
              outcome: 'ok',
              summary: 'pushed ' + worktree.branch,
              via: 'agent',
              agent: ticket.id,
              callId: actor.callId
            })
          } catch (pushError: any) {
            await appendAudit(ctx, config, {
              action: 'ticket.push',
              platform: ticket.platform,
              project: ticket.project,
              number: ticket.number ?? null,
              outcome: 'error',
              code: String(pushError?.code ?? 'unavailable'),
              summary: String(pushError?.message ?? pushError).slice(0, 300),
              via: 'agent',
              agent: ticket.id,
              callId: actor.callId
            }).catch(() => {})
            throw pushError
          }
          const base = baseBranch
          // Auto-close via PR description is a GitHub-only convention: only GitHub gets `Closes #N`.
          const closing = ticket.platform === 'github' && ticket.number ? 'Closes #' + ticket.number : ''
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
            summary.slice(0, 3000),
            closing
          ]
            .filter((line, index, all) => line !== '' || (index > 0 && all[index - 1] !== ''))
            .join('\\n')
          const created = await runAsAgent(actor, async () =>
            createPullAction(await actionDeps(ctx, config, deps), {
              platform: ticket.platform,
              project: ticket.project,
              title: 'ticket ' + ticket.id + ': ' + ticket.title.slice(0, 180),
              head: worktree.branch,
              base,
              body,
              draft: true,
              idempotencyKey: 'ticket-pr:' + ticket.id
            })
          )
          pr = created
          {
            const rs = reviewStateOf({
              ...ticket,
              pr: {
                number: created?.number,
                url: created?.webUrl,
                headSha: created?.head?.sha ?? null,
                isDraft: true,
                draft: true,
                state: 'open',
                mergeable: null,
                reviewDecision: null
              }
            })
            ticket = await patchTicketEvent(
              ctx,
              config,
              ticket.id,
              {
                pr: {
                  number: created?.number ?? null,
                  url: created?.webUrl ?? null,
                  headSha: created?.head?.sha ?? null,
                  state: 'open',
                  isDraft: created?.isDraft === true || created?.draft === true,
                  draft: created?.isDraft === true || created?.draft === true,
                  mergeable: created?.mergeable ?? null,
                  reviewDecision: created?.reviewDecision ?? null,
                  reviewState: rs
                }
              },
              'pr_opened',
              { number: created?.number ?? null, stage: rs.stage }
            )
          }
        } catch (error: any) {
          prWarning = 'autoPr failed: ' + String(error?.message ?? error).slice(0, 300)
        }
      }
    }

    // Rework on an existing PR: push the new commits to the same branch and refresh the PR head;
    // never open a duplicate PR.
    if (work.commits > 0 && policy.autoPr && ticket.prNumber && canWrite) {
      try {
        if (resolvedExecution && resolvedExecution.backend === 'anydev')
          await runGitOnHost(ctx, resolvedExecution, worktree.path, ['push', 'origin', worktree.branch], { timeout: 120000, signal })
        else await runGit(worktree.path, ['push', 'origin', worktree.branch], { timeout: 120000 })
        await appendAudit(ctx, config, {
          action: 'ticket.push',
          platform: ticket.platform,
          project: ticket.project,
          number: ticket.number ?? null,
          outcome: 'ok',
          summary: 'pushed rework to ' + worktree.branch,
          via: 'agent',
          agent: ticket.id,
          callId: actor.callId
        }).catch(() => {})
        pr = {
          number: ticket.prNumber,
          webUrl: ticket.prUrl ?? null,
          head: { sha: work.headSha ?? null },
          isDraft: ticket.pr?.isDraft === true
        }
        ticket = await patchTicketEvent(
          ctx,
          config,
          ticket.id,
          {
            pr: {
              ...(ticket.pr || {}),
              number: ticket.prNumber,
              headSha: work.headSha ?? ticket.pr?.headSha ?? null,
              state: ticket.pr?.state ?? 'open'
            }
          },
          'pr_pushed',
          { headSha: work.headSha ?? null }
        )
      } catch (error: any) {
        prWarning = 'rework push failed: ' + String(error?.message ?? error).slice(0, 300)
      }
    }
    // CI wait gate (#7): after autoPr opened a PR, poll its head checks read-only until they settle.
    // Failure/timeout/error only add a warning; the ticket is still finalized as done and never merged.
    let checksWarning: string | null = null
    if (pr?.number && policy.waitForChecks && canWrite && !ticket.dryRun) {
      let checks: any = null
      try {
        checks = await waitForTicketChecks(ctx, config, deps, ticket, pr, {
          timeoutSec: policy.checksTimeoutSec,
          intervalSec: policy.checksIntervalSec,
          isCancelled,
          signal
        })
      } catch (error: any) {
        checks = {
          state: 'error',
          checks: [],
          at: new Date().toISOString(),
          timedOut: false,
          error: String(error?.message ?? error).slice(0, 300)
        }
      }
      const ok = checks.state === 'success'
      const note =
        'CI checks ' +
        checks.state +
        ' for PR #' +
        pr.number +
        ' (' +
        (checks.checks?.length ?? 0) +
        ' item(s))' +
        (checks.timedOut ? ' [timed out]' : '') +
        (checks.cancelled ? ' [cancelled]' : '') +
        (checks.error ? ': ' + checks.error : '')
      ticket = await patchTicket(ctx, config, ticket.id, {
        checks,
        history: addHistory(ticket, ticket.state, note)
      })
      if (!ok) checksWarning = 'CI checks ' + checks.state + ' for PR #' + pr.number + (checks.error ? ': ' + checks.error : '')
      if (await isCancelled()) return await settleCancelled('cancelled while waiting for CI checks')
    }

    // Result comment back to the source issue (when the ticket came from one).
    let commentUrl: string | null = null
    let commentWarning: string | null = null
    if (ticket.number) {
      if (!canWrite) {
        commentWarning =
          gov.dryRun === true
            ? 'result comment skipped: dryRun is on (no upstream writes)'
            : 'result comment skipped: writeEnabled is off or the repo is not in allowRepos'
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
            .join('\\n')
          const posted = await runAsAgent(actor, async () =>
            commentOnIssueAction(await actionDeps(ctx, config, deps), {
              platform: ticket.platform,
              project: ticket.project,
              number: String(ticket.number),
              body: text,
              idempotencyKey: 'ticket-result:' + ticket.id
            })
          )
          commentUrl = posted?.htmlUrl ?? posted?.webUrl ?? null
        } catch (error: any) {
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
      const warning = [baseFetchWarning, localWorktreeWarning, prWarning, checksWarning, commentWarning].filter(Boolean).join('; ') || null
      const next = {
        ...current,
        state: 'done',
        finishedAt: now,
        updatedAt: now,
        lease: null,
        prNumber: pr?.number ?? null,
        prUrl: pr?.webUrl ?? null,
        commentUrl,
        warning,
        history: addHistory(current, 'done', 'worker finished' + (pr?.number ? ', PR #' + pr.number : '') + (warning ? ' (warnings)' : ''))
      }
      data.tickets[index] = next
      await writeState(ctx, config, data)
      return next
    }).then(async (done: any) => {
      if (done.state !== 'done' || policy.cleanup !== true) return done
      // Cleanup is best-effort after the ticket is already durably done: any failure here is
      // recorded on `ticket.cleanup`, never allowed to flip done → failed.
      try {
        // Optional cleanup (ticketCleanup: true): remove the worktree and local ticket branch only
        // when the work is safe to discard — a PR was created (the branch is pushed) or there were
        // no commits. Unpushed commits are never thrown away; the ticket says why it was skipped.
        if (work.commits > 0 && !done.prNumber) {
          return patchTicket(ctx, config, done.id, {
            cleanup: {
              at: new Date().toISOString(),
              done: false,
              reason: 'cleanup skipped: no PR/push — unpushed worktree changes are kept'
            },
            history: addHistory(done, 'done', 'cleanup skipped: no PR/push')
          })
        }
        const removed = { worktree: false, branch: false }
        if (resolvedExecution && resolvedExecution.backend === 'anydev') {
          try {
            await runGitOnHost(ctx, resolvedExecution, worktree.repoDir, ['worktree', 'remove', '--force', worktree.path], {
              timeout: 60000,
              signal
            })
            removed.worktree = true
          } catch {}
          if (removed.worktree) {
            try {
              await runGitOnHost(ctx, resolvedExecution, worktree.repoDir, ['branch', '-D', worktree.branch], { signal })
              removed.branch = true
            } catch {}
            try {
              await runGitOnHost(ctx, resolvedExecution, worktree.repoDir, ['worktree', 'prune'], { signal })
            } catch {}
          }
        } else {
          try {
            await runGit(worktree.repoDir, ['worktree', 'remove', '--force', worktree.path], { timeout: 60000 })
            removed.worktree = true
          } catch {}
          if (removed.worktree) {
            try {
              await runGit(worktree.repoDir, ['branch', '-D', worktree.branch])
              removed.branch = true
            } catch {}
            try {
              await runGit(worktree.repoDir, ['worktree', 'prune'])
            } catch {}
          }
        }
        return patchTicket(ctx, config, done.id, {
          cleanup: { at: new Date().toISOString(), done: removed.worktree && removed.branch, ...removed },
          history: addHistory(
            done,
            'done',
            'cleanup ' + (removed.worktree && removed.branch ? 'removed worktree + branch ' + worktree.branch : 'partially failed')
          )
        })
      } catch (cleanupError: any) {
        return patchTicket(ctx, config, done.id, {
          cleanup: { at: new Date().toISOString(), done: false, error: String(cleanupError?.message ?? cleanupError).slice(0, 300) },
          history: addHistory(done, 'done', 'cleanup error: ' + String(cleanupError?.message ?? cleanupError).slice(0, 200))
        })
      }
    })
  } catch (error: any) {
    const message = String(error?.message ?? error).slice(0, 500)
    if (await isTicketCancelled(ctx, config, ticket.id)) {
      const current: any = await getTicket(ctx, config, ticket.id)
      return patchTicket(ctx, config, ticket.id, {
        error: null,
        history: addHistory(current, 'cancelled', 'settled while cancelling: ' + message.slice(0, 200))
      })
    }
    return patchTicketEvent(
      ctx,
      config,
      ticket.id,
      {
        state: 'failed',
        lease: null,
        finishedAt: new Date().toISOString(),
        error: message,
        history: addHistory(ticket, 'failed', message)
      },
      'failed',
      { error: message }
    )
  } finally {
    activeWorkers.delete(ticket.id)
    // Always try to archive the worker session, whatever the settlement outcome (done / failed /
    // cancelled). A session left behind is exactly the clutter this option prevents; failures are
    // recorded as a warning, never allowed to change the ticket state.
    if (policy.archiveSession && worker?.sessionId) {
      const result = await archiveWorkerSession(ctx, worker.sessionId)
      try {
        const current: any = await getTicket(ctx, config, ticket.id)
        const note = result.archived ? 'worker session archived' : 'worker session archive failed: ' + result.reason
        const warning = result.archived
          ? current.warning
          : [current.warning, 'session archive failed: ' + result.reason].filter(Boolean).join('; ')
        await patchTicket(ctx, config, ticket.id, {
          sessionArchive: {
            at: new Date().toISOString(),
            archived: result.archived,
            sessionId: worker.sessionId,
            ...(result.reason ? { reason: result.reason } : {})
          },
          ...(warning && warning !== current.warning ? { warning } : {}),
          history: addHistory(current, current.state, note)
        })
      } catch {}
    }
  }
}

const policyOfConfig = (config: any) => ticketPolicy(config)
export async function archiveTicketSessions(ctx: any, config: any = {}, options: { dryRun?: boolean } = {}): Promise<any> {
  const data = await readState(ctx, config)
  const settled = ['done', 'failed', 'cancelled', 'skipped']
  const candidates = data.tickets.filter(
    (t: any) => settled.includes(t.state) && typeof t.sessionId === 'string' && t.sessionId.startsWith('session-')
  )
  const ids = [...new Set(candidates.map((t: any) => t.sessionId))] as string[]
  if (options.dryRun) return { dryRun: true, executed: false, total: ids.length, ids }
  const results: any[] = []
  for (const id of ids) results.push({ sessionId: id, ...(await archiveWorkerSession(ctx, id)) })
  return {
    executed: true,
    total: ids.length,
    archived: results.filter((r) => r.archived).length,
    failed: results.filter((r) => !r.archived).length,
    results
  }
}

/** Tickets running in this process (bounded by ticketMaxConcurrent; no global serialization). */
const runningTickets = new Set<string>()
/** Tickets queued to run in this process (prevents the pump from double-scheduling). */
const scheduledIds = new Set<string>()

/** Ticket ids a ticket depends on that are not in the `done` state (empty when none / unknown). */
export async function unmetDependencies(ctx: any, config: any = {}, id: string): Promise<string[]> {
  const data = await readState(ctx, config)
  const byId = new Map((data.tickets || []).map((t: any) => [String(t.id), t]))
  const ticket: any = byId.get(String(id))
  if (!ticket || !Array.isArray(ticket.dependsOn)) return []
  return ticket.dependsOn.filter((dep: string) => byId.get(String(dep))?.state !== 'done')
}
/** Start a ticket run in the background; returns immediately with the ticket. */
export function queueTicketRun(
  ctx: any,
  config: any = {},
  id: string,
  deps: any = {}
): { id: string; scheduled: boolean; alreadyScheduled: boolean } {
  const ticketId = String(id ?? '')
  if (scheduledIds.has(ticketId)) return { id: ticketId, scheduled: false, alreadyScheduled: true }
  const limit = policyOfConfig(config).maxConcurrentTickets
  if (runningTickets.size + scheduledIds.size >= limit) return { id: ticketId, scheduled: false, alreadyScheduled: false }
  scheduledIds.add(ticketId)
  const job = (async () => {
    runningTickets.add(ticketId)
    scheduledIds.delete(ticketId)
    try {
      // Single-writer safety: if another live instance owns the stateDir, drop this schedule.
      if (await instanceLeaseHeldByOther(ctx, config)) return
      // Auto-run paths (poll + ticketAutoRun, pump, poll run=true, retry run=true) call this.
      // A mention ticket from untrusted comment text must wait for an explicit ticket_run /
      // approval; skip it here (leave queued) instead of turning it into a worker failure.
      let current: any = null
      try {
        current = await getTicket(ctx, config, ticketId)
      } catch {}
      if (current && needsApproval(current)) return
      await runTicket(ctx, config, ticketId, deps)
    } catch (error: any) {
      // runTicket settles its own worker errors on the ticket; only early throws (disabled,
      // missing, or lost the queued->running race) reach here. Record them on tickets that
      // are still queued; never overwrite a ticket another runner already owns.
      if (String(error?.code ?? '') !== 'conflict') {
        try {
          const current: any = await getTicket(ctx, config, ticketId)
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
      runningTickets.delete(ticketId)
      scheduledIds.delete(ticketId)
    }
  })()
  void job
  return { id: ticketId, scheduled: true, alreadyScheduled: false }
}

/** Whether a ticket run is currently in flight (first id, for display/back-compat). */
export function runningTicket(): string | null {
  for (const id of runningTickets) return id
  return null
}

/** All tickets currently running in this process. */
export function runningTicketIds(): string[] {
  return [...runningTickets]
}

/** Keep the seen dedupe map bounded: newest N entries by timestamp. */
export function pruneSeen(seen: Record<string, string>, max = 2000): Record<string, string> {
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
export async function recoverTickets(
  ctx: any,
  config: any = {},
  options: { resume?: boolean } = {}
): Promise<{ recovered: string[]; resumed?: string[]; skipped: string[]; reason?: string }> {
  const policy = ticketPolicy(config)
  if (!policy.enabled) return { recovered: [], skipped: [] }
  // Single-writer safety: never recover/pump when another live DSH instance owns this stateDir.
  const lease = await acquireInstanceLease(ctx, config)
  if (!lease.acquired) return { recovered: [], resumed: [], skipped: [], reason: lease.reason }
  const resume = options.resume === true && policy.autoRun
  return serialize(async () => {
    const data = await readState(ctx, config)
    const now = new Date().toISOString()
    const recovered: string[] = []
    const resumed: string[] = []
    for (const t of data.tickets) {
      if (t.dryRun === true && t.state === 'queued') {
        t.state = 'skipped'
        t.error = 'dry-run plan; never executed'
        t.updatedAt = now
        t.history = addHistory(t, 'skipped', 'legacy dry-run plan skipped on recovery')
        recovered.push(t.id)
        continue
      }
      if (t.state !== 'running' && t.state !== 'waiting_input') continue
      if (activeWorkers.has(t.id) || runningTickets.has(t.id) || scheduledIds.has(t.id)) continue
      const leaseExpired = t.lease ? leaseIsStale(t.lease, Date.parse(now), WORKER_LEASE_TTL_MS) : true
      if (resume && leaseExpired) {
        // Opt-in auto-resume (ticketAutoRun + recover resume): the interrupted run goes back to
        // the queue with its lease cleared; the pump will pick it up like any queued ticket.
        t.state = 'queued'
        t.lease = null
        if (t.help && t.help.status === 'waiting') t.help = { ...t.help, status: 'interrupted' }
        t.updatedAt = now
        t.history = addHistory(t, 'queued', 'interrupted by DSH restart; auto-resumed to the queue')
        t.events = appendEvent(t, 'recovered', { action: 'resumed' })
        resumed.push(t.id)
        recovered.push(t.id)
        continue
      }
      t.state = 'failed'
      t.lease = null
      t.error = 'worker interrupted by DSH restart/reload before finishing; use ticket_retry to run again'
      t.finishedAt = now
      t.updatedAt = now
      t.history = addHistory(t, 'failed', 'interrupted by DSH restart/reload')
      t.events = appendEvent(t, 'recovered', { action: 'failed', leaseExpired })
      recovered.push(t.id)
    }
    data.seen = pruneSeen(data.seen, 2000)
    await writeState(ctx, config, data)
    return { recovered, resumed, skipped: [] }
  })
}

/**
 * Pump queued tickets when ticketAutoRun is on (FIFO, one at a time). Called from the
 * 15s interval installed in apply(); also safe to call manually. Without ticketAutoRun,
 * queued tickets wait for ticket_run / the Run button.
 */
export async function pumpTickets(ctx: any, config: any = {}): Promise<{ started: string[]; reason?: string }> {
  const policy = ticketPolicy(config)
  if (!policy.enabled || !policy.autoRun) return { started: [] }
  const room = policy.maxConcurrentTickets - runningTickets.size - scheduledIds.size
  if (room <= 0) return { started: [] }
  const gov = policyOf(config)
  // dryRun is a preview mode: never start workers or mutate the queue automatically.
  if (gov.dryRun) return { started: [] }
  // Single-writer safety: only the instance holding the stateDir lease may dispatch tickets.
  const lease = await acquireInstanceLease(ctx, config)
  if (!lease.acquired) return { started: [], reason: lease.reason }
  const data = await readState(ctx, config)
  // Do not hand a ticket to a worker when the write gate is closed: it would only fail at
  // runTicket. Leave it queued until writes are enabled and allowRepos permits the repo.
  const byId = new Map(data.tickets.map((t) => [t.id, t]))
  const depsMet = (t: any): boolean => !Array.isArray(t.dependsOn) || t.dependsOn.every((id: string) => byId.get(id)?.state === 'done')
  // Per-repo cap (ticketRepoMaxConcurrent > 0): count running + scheduled tickets on the same project.
  const repoLimit = policy.repoMaxConcurrent
  const repoLoad = (project: string): number => {
    let n = 0
    for (const id of runningTickets) {
      const t = byId.get(id)
      if (t && t.project === project) n++
    }
    for (const id of scheduledIds) {
      const t = byId.get(id)
      if (t && t.project === project) n++
    }
    return n
  }
  const priorityOf = (t: any): number => {
    const p = Number(t.priority)
    return Number.isFinite(p) && p >= 1 && p <= 5 ? p : 3
  }
  const queued = data.tickets
    .filter(
      (t) =>
        t.state === 'queued' &&
        t.dryRun !== true &&
        !scheduledIds.has(t.id) &&
        writeAllowed(gov, t.project) &&
        !needsApproval(t) &&
        depsMet(t) &&
        !(t.execution && t.execution.backend === 'anydev' && t.execution.envStatus && t.execution.envStatus !== 'running')
    )
    .sort((a, b) => priorityOf(a) - priorityOf(b) || String(a.createdAt).localeCompare(String(b.createdAt)))
  const started: string[] = []
  for (const next of queued) {
    if (started.length >= room) break
    if (repoLimit > 0 && repoLoad(String(next.project ?? '')) >= repoLimit) continue
    const res = queueTicketRun(ctx, config, next.id)
    if (res.scheduled) started.push(next.id)
  }
  return { started }
}

/** Poll one repo for new ticket triggers (labels / mentions) and enqueue tickets. */
export async function pollTicketRepo(
  ctx: any,
  config: any = {},
  { platform, project }: { platform: string; project: string },
  deps: any = {}
): Promise<any> {
  const policy = ticketPolicy(config)
  if (!policy.enabled) throw new PlatformError('forbidden', 'ticket engine is disabled: set ticketsEnabled=true in the dsh-tracker config')
  // Same owner/repo boundary as ticket creation: project is interpolated into upstream
  // API paths, so a query string, extra segment or unsafe character must be refused before
  // any adapter call. Tools/routes pass strings; reject anything that is not a plain platform slug.
  if (!(PLATFORM_IDS as string[]).includes(platform) || !validTicketProject(String(project ?? ''), platform)) {
    throw new PlatformError('invalid', 'poll needs platform (' + PLATFORM_IDS.join('|') + ') and project (owner/repo)')
  }
  // Polling enqueues new tickets, which is a ticket write: the same writeEnabled + allowRepos
  // gate applies to the 60s background poller too (it bypasses the HTTP route).
  const gov = policyOf(config)
  if (gov.dryRun) throw new PlatformError('forbidden', 'polling is skipped: dryRun is on (no queue changes)', { platform })
  if (!writeAllowed(gov, String(project))) {
    throw new PlatformError(
      'forbidden',
      gov.writeEnabled ? `project ${project} is not in allowRepos` : 'writes are disabled: set writeEnabled=true in the plugin config',
      {
        platform
      }
    )
  }
  const allowedRepos = ticketRepoList(config)
  if (allowedRepos.length > 0 && !allowedRepos.some((r) => r.project === project && (!r.platform || r.platform === platform)))
    return { created: 0, scanned: 0 }
  const reg = await (deps.getRegistry
    ? deps.getRegistry()
    : (async () =>
        buildRegistry(await (deps.loadAccounts ? deps.loadAccounts() : defaultLoadAccounts(ctx, config)), policyOf(config), {
          fetchImpl: deps.fetchImpl ?? globalThis.fetch
        }))())
  const adapter: PlatformAdapter = reg.byPlatform(platform)
  const ref = { platform, host: ticketHost(platform), path: project, id: project }
  const issuePage: any = await adapter.listIssues(ref, { state: 'open', limit: 50 })
  const issues = Array.isArray(issuePage) ? issuePage : (issuePage?.items ?? [])
  let viewer: string | null = null
  try {
    viewer = (await adapter.verifyAuth())?.login ?? null
  } catch {}
  const seen = (await readState(ctx, config)).seen
  const created: any[] = []
  for (const issue of Array.isArray(issues) ? issues : []) {
    const labelNames = (issue.labels ?? []).map((label: any) => (typeof label === 'string' ? label : label?.name)).filter(Boolean)
    const matched = labelNames.find((name: string) => policy.labels.includes(name))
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
        const commentPage: any = await adapter.listIssueComments(ref, issue.number, { limit: 50 })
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
          if (!result.replayed) {
            created.push(result.ticket)
            try {
              const { notifyHuman } = await import('./notify.ts')
              await notifyHuman(ctx, config, {
                kind: 'approval',
                ticketId: result.ticket.id,
                title: result.ticket.title,
                text: '工单 ' + result.ticket.id + ' 来自外部 @提及，需要人工确认后才会运行',
                signature: result.ticket.id + ':approval'
              })
            } catch {}
          }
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
export async function pollTicketTriggers(ctx: any, config: any = {}, deps: any = {}): Promise<any> {
  const repos = ticketRepoList(config)
  const results: any[] = []
  for (const repo of repos) {
    try {
      results.push({ ...repo, ...(await pollTicketRepo(ctx, config, repo, deps)) })
    } catch (error: any) {
      results.push({ ...repo, error: String(error?.message ?? error).slice(0, 200) })
    }
  }
  // Aggregate shape mirrors pollTicketRepo so a single-repo and a scan-all poll can be
  // treated the same by the route audit and the tool (created / tickets / scanned plus
  // per-repo detail).
  const tickets: string[] = []
  let scanned = 0
  for (const repo of results) {
    if (Array.isArray(repo.tickets)) tickets.push(...repo.tickets)
    if (Number.isFinite(repo.scanned)) scanned += repo.scanned
  }
  return { created: tickets.length, tickets, scanned, repos: results }
}
