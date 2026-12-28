/** M2 ticket engine: durable queue, triggers, lifecycle orchestration and archival. */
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
  triggerKeyOf,
  addHistory
} from './ticket-store.ts'
import { ticketPolicy, ticketRepoList, validTicketProject, ticketHost, safeBaseRef } from '../domain/ticket-policy.ts'
import { PLATFORM_IDS } from '../../shared/platforms-meta.ts'
import type { PlatformAdapter } from '../../shared/contracts.ts'
import { commentOnIssueAction, createPullAction } from './platform-actions.ts'
import {
  runGit,
  needsApproval,
  resolveTicketRepo,
  lastAssistantText,
  waitForTurnEnd,
  startWorkerSession,
  archiveWorkerSession,
  runVerifyCommand,
  commitWorktree,
  actionDeps,
  waitForTicketChecks,
  defaultBranchOf
} from './ticket-runner.ts'

export { ticketsFile, listTickets, getTicket, createTicket, triggerKeyOf, patchTicket, addHistory } from './ticket-store.ts'
export { needsApproval, approveTicket, resolveTicketRepo, buildWorkerPrompt, lastAssistantText } from './ticket-runner.ts'
export { TICKET_STATES, TICKET_TRIGGERS, ticketPolicy, ticketRepoList, validTicketProject } from '../domain/ticket-policy.ts'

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
  try {
    const repo = await resolveTicketRepo(ctx, config, ticket)
    const baseBranch = await defaultBranchOf(repo.dir)
    // Start from the freshest base: fetch it before reading the SHA so a stale local main
    // never becomes the worktree base. No remote/unreachable origin is fine — then local is used.
    let baseFetched = false
    let baseFetchWarning: string | null = null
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
    const worktreeWarning = warningParts.join('; ') || null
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
    worktree = {
      path: worktreePath,
      branch,
      baseBranch,
      baseSha,
      baseRef,
      baseSource,
      baseFetched,
      repoDir: repo.dir
    }
    ticket = await patchTicket(ctx, config, ticket.id, {
      worktree,
      ...(worktreeWarning ? { warning: worktreeWarning } : {}),
      history: addHistory(ticket, 'running', 'worktree ' + branch + ' @ ' + baseSha.slice(0, 10) + ' (' + baseSource + baseRef + ')')
    })
    // A cancel can land after queued->running but before the worker session exists.
    if (await isTicketCancelled(ctx, config, ticket.id)) {
      try {
        await runGit(worktree.repoDir, ['worktree', 'remove', '--force', worktree.path])
        await runGit(worktree.repoDir, ['branch', '-D', worktree.branch])
      } catch {}
      return patchTicket(ctx, config, ticket.id, {
        state: 'cancelled',
        history: addHistory(ticket, 'cancelled', 'cancelled before worker start')
      })
    }

    worker = await startWorkerSession(ctx, config, ticket, worktree, signal)
    activeWorkers.set(ticket.id, worker.agent)
    ticket = await patchTicket(ctx, config, ticket.id, {
      sessionId: worker.sessionId,
      workerSandbox: worker.workerSandbox,
      history: addHistory(
        ticket,
        'running',
        'worker session ' + worker.sessionId + (worker.workerSandbox === 'workspace-write' ? ' (workspace-write sandbox)' : '')
      )
    })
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
      const current: any = await getTicket(ctx, config, ticket.id)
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
        await runGit(worktree.repoDir, ['worktree', 'remove', '--force', worktree.path])
        await runGit(worktree.repoDir, ['branch', '-D', worktree.branch])
      } catch {}
      const current: any = await getTicket(ctx, config, ticket.id)
      return patchTicket(ctx, config, ticket.id, { state: 'cancelled', history: addHistory(current, 'cancelled', note) })
    }
    if (await isCancelled()) return await settleCancelled('cancelled while finalizing')
    let summary = lastAssistantText(waited.events)
    if (!summary) summary = '(worker finished without assistant text)'
    ticket = await patchTicket(ctx, config, ticket.id, { summary: summary.slice(0, 12000) })

    // Optional pre-commit acceptance gate (#6): run the configured command inside the ticket
    // worktree before the engine commits. A failure stops BEFORE any commit/push/PR/comment.
    if (policy.verifyCommand) {
      const verdict = await runVerifyCommand(worktree.path, policy.verifyCommand, policy.verifyTimeoutSec)
      ticket = await patchTicket(ctx, config, ticket.id, {
        verification: { ...verdict, at: new Date().toISOString(), command: policy.verifyCommand },
        history: addHistory(ticket, 'running', 'verify ' + (verdict.ok ? 'passed' : 'failed') + ': ' + policy.verifyCommand)
      })
      if (!verdict.ok) {
        throw new PlatformError('conflict', 'pre-commit verification failed (' + verdict.reason + '): ' + verdict.output.slice(0, 300))
      }
    }

    const work = await commitWorktree(worktree, ticket)
    ticket = await patchTicket(ctx, config, ticket.id, {
      changes: work.changes,
      commits: work.commits,
      diffStat: work.stat,
      history: addHistory(ticket, 'running', 'worker finished: ' + work.commits + ' commit(s)')
    })
    if (await isCancelled()) return await settleCancelled('cancelled before push/PR; worktree discarded')

    let pr: any = null
    let prWarning: string | null = null
    // dryRun: no upstream writes at all — autoPr must not push or open a PR, and the result
    // comment must not be posted. Local worktree/commit still happen; nothing leaves the machine.
    const canWrite = writeAllowed(gov, ticket.project) && gov.dryRun !== true
    if (work.commits > 0 && policy.autoPr) {
      if (!canWrite) {
        prWarning =
          gov.dryRun === true
            ? 'autoPr skipped: dryRun is on (no push, no PR)'
            : 'autoPr skipped: writeEnabled is off or the repo is not in allowRepos'
      } else {
        try {
          try {
            await runGit(worktree.path, ['push', '-u', 'origin', worktree.branch], { timeout: 120000 })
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
        } catch (error: any) {
          prWarning = 'autoPr failed: ' + String(error?.message ?? error).slice(0, 300)
        }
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
      const warning = [worktreeWarning, prWarning, checksWarning, commentWarning].filter(Boolean).join('; ') || null
      const next = {
        ...current,
        state: 'done',
        finishedAt: now,
        updatedAt: now,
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
    return patchTicket(ctx, config, ticket.id, {
      state: 'failed',
      finishedAt: new Date().toISOString(),
      error: message,
      history: addHistory(ticket, 'failed', message)
    })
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

/**
 * One-shot cleanup of historical ticket worker sessions: archive every settled ticket's
 * session that is not already archived. Purely local (no remote writes); `dryRun` only lists.
 */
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

/** Serialize runs so only one worker consumes the queue at a time. */
let runChain: Promise<void> = Promise.resolve()
let runningTicketId: string | null = null
/** Tickets queued to run in this process (prevents the pump from double-scheduling). */
const scheduledIds = new Set<string>()

/** Start a ticket run in the background; returns immediately with the ticket. */
export function queueTicketRun(
  ctx: any,
  config: any = {},
  id: string,
  deps: any = {}
): { id: string; scheduled: boolean; alreadyScheduled: boolean } {
  const ticketId = String(id ?? '')
  if (scheduledIds.has(ticketId)) return { id: ticketId, scheduled: false, alreadyScheduled: true }
  scheduledIds.add(ticketId)
  const job = runChain.then(async () => {
    runningTicketId = ticketId
    try {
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
export function runningTicket(): string | null {
  return runningTicketId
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
export async function recoverTickets(ctx: any, config: any = {}): Promise<{ recovered: string[] }> {
  const policy = ticketPolicy(config)
  if (!policy.enabled) return { recovered: [] }
  return serialize(async () => {
    const data = await readState(ctx, config)
    const now = new Date().toISOString()
    const recovered: string[] = []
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
export async function pumpTickets(ctx: any, config: any = {}): Promise<{ started: string[] }> {
  const policy = ticketPolicy(config)
  if (!policy.enabled || !policy.autoRun) return { started: [] }
  if (runningTicketId) return { started: [] }
  const gov = policyOf(config)
  // dryRun is a preview mode: never start workers or mutate the queue automatically.
  if (gov.dryRun) return { started: [] }
  const data = await readState(ctx, config)
  // Do not hand a ticket to a worker when the write gate is closed: it would only fail at
  // runTicket. Leave it queued until writes are enabled and allowRepos permits the repo.
  const queued = data.tickets
    .filter(
      (t) => t.state === 'queued' && t.dryRun !== true && !scheduledIds.has(t.id) && writeAllowed(gov, t.project) && !needsApproval(t)
    )
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
  const next = queued[0]
  if (!next) return { started: [] }
  queueTicketRun(ctx, config, next.id)
  return { started: [next.id] }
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
