/** PR reflow: derive the review/merge-ready state from ticket.pr and refresh it from the platform (read-only). */
import { PlatformError } from '../platforms/errors.ts'
import { ticketPolicy } from '../domain/ticket-policy.ts'
import { getTicket, readState, patchTicketEvent } from './ticket-store.ts'
import { buildRegistry, defaultLoadAccounts, policyOf } from './policy.ts'

export interface ReviewState {
  stage:
    | 'none'
    | 'pr-open'
    | 'pr-draft'
    | 'checks-waiting'
    | 'checks-failed'
    | 'checks-ready'
    | 'review-ready'
    | 'mergeable'
    | 'merged'
    | 'closed'
  stale: boolean
  reasons: string[]
}

/** Pure derivation from ticket.pr (never reads the network). */
export function reviewStateOf(ticket: any): ReviewState {
  const pr = ticket?.pr
  if (!pr || !pr.number) return { stage: 'none', stale: false, reasons: [] }
  if (pr.state === 'merged' || pr.mergedAt) return { stage: 'merged', stale: false, reasons: [] }
  if (pr.state === 'closed') return { stage: 'closed', stale: false, reasons: ['PR is closed'] }
  const headSha = String(pr.headSha || '')
  const worktreeHead = String(ticket.worktree?.headSha || ticket.worktree?.baseSha || '')
  // Stale = the PR head is not the commit this ticket last recorded (or unknown).
  const stale = !!(headSha && worktreeHead && headSha !== worktreeHead)
  const reasons: string[] = []
  if (pr.isDraft) reasons.push('PR is a draft')
  const checksState = String(pr.checks?.state ?? '')
  if (checksState && ['pending', 'none'].includes(checksState)) {
    return { stage: 'checks-waiting', stale, reasons: [...reasons, 'CI checks ' + checksState] }
  }
  if (checksState && ['failure', 'error', 'timeout', 'cancelled'].includes(checksState)) {
    return { stage: 'checks-failed', stale, reasons: [...reasons, 'CI checks ' + checksState] }
  }
  const reviewDecision = String(pr.reviewDecision ?? '')
  if (reviewDecision === 'CHANGES_REQUESTED') reasons.push('changes requested')
  if (reviewDecision === 'REVIEW_REQUIRED') reasons.push('review required')
  if (pr.mergeable === false) reasons.push('merge conflict / not mergeable')
  if (pr.mergeable == null) reasons.push('mergeability unknown')
  if (pr.isDraft) return { stage: 'pr-draft', stale, reasons }
  if (reviewDecision === 'CHANGES_REQUESTED') return { stage: 'pr-open', stale, reasons }
  if (reviewDecision === 'REVIEW_REQUIRED' || pr.mergeable == null) return { stage: 'review-ready', stale, reasons }
  if (checksState && !['success', 'neutral', 'skipped'].includes(checksState)) return { stage: 'pr-open', stale, reasons }
  if (pr.mergeable === true && (checksState === 'success' || !checksState)) {
    return { stage: 'mergeable', stale, reasons: [] }
  }
  return { stage: 'pr-open', stale, reasons }
}

export interface RefreshResult {
  ticketId: string
  changed: boolean
  stage: string
  stale: boolean
  ticket?: any
}

/**
 * Refresh one ticket's PR facts (pull, checks, reviews) through the read-only adapter registry,
 * write them back to ticket.pr and append a pr_refreshed event when anything changed.
 */
export async function refreshTicketPr(ctx: any, config: any = {}, ticketId: string, deps: any = {}): Promise<RefreshResult> {
  const ticket = await getTicket(ctx, config, ticketId)
  if (!ticket.prNumber) throw new PlatformError('conflict', 'ticket ' + ticket.id + ' has no PR to refresh')
  const reg = await (deps.getRegistry
    ? deps.getRegistry()
    : (async () =>
        buildRegistry(await (deps.loadAccounts ? deps.loadAccounts() : defaultLoadAccounts(ctx, config)), policyOf(config), {
          fetchImpl: deps.fetchImpl ?? globalThis.fetch
        }))())
  const adapter: any = reg.byPlatform(ticket.platform)
  const ref = { platform: ticket.platform, host: '', path: ticket.project, id: ticket.project }
  const pull: any = await adapter.getPull(ref, ticket.prNumber)
  let checks: any = null
  try {
    if (typeof adapter.getPullChecks === 'function') checks = await adapter.getPullChecks(ref, ticket.prNumber)
  } catch {}
  let reviews: any[] = []
  try {
    if (typeof adapter.listReviews === 'function') {
      const r = await adapter.listReviews(ref, ticket.prNumber)
      reviews = Array.isArray(r) ? r : (r?.items ?? [])
    }
  } catch {}
  let reviewComments: any[] = []
  try {
    if (typeof adapter.listReviewComments === 'function') {
      const rc = await adapter.listReviewComments(ref, ticket.prNumber)
      reviewComments = Array.isArray(rc) ? rc : (rc?.items ?? [])
    }
  } catch {}
  const failedChecks = (checks?.checks ?? [])
    .filter((c: any) => c && /fail|error|cancel|timeout/i.test(String(c.conclusion ?? c.status ?? '')))
    .map((c: any) => (c.name || 'check') + (c.conclusion ? ': ' + c.conclusion : c.status ? ': ' + c.status : ''))
    .slice(0, 8)
  const feedback = {
    reviewComments: reviewComments
      .filter((c: any) => c && c.body && !c.resolved)
      .map((c: any) => (c.author?.login || c.user?.login || 'reviewer') + ': ' + String(c.body).slice(0, 300))
      .slice(0, 8),
    failedChecks,
    conflictFiles: [],
    previousSummary: String(ticket.summary || '').slice(0, 1200)
  }
  const next = {
    number: ticket.prNumber,
    feedback,
    url: ticket.prUrl ?? pull.webUrl ?? null,
    headSha: pull.head?.sha ?? ticket.pr?.headSha ?? null,
    state: pull.state ?? 'open',
    isDraft: pull.isDraft === true,
    draft: pull.isDraft === true,
    mergeable: pull.mergeable ?? null,
    mergeableState: pull.mergeableState ?? null,
    reviewDecision: pull.reviewDecision ?? null,
    mergedAt: pull.mergedAt ?? null,
    reviews: {
      total: reviews.length,
      approved: reviews.filter((r: any) => String(r.state || '').toUpperCase() === 'APPROVED').length,
      changesRequested: reviews.filter((r: any) => String(r.state || '').toUpperCase() === 'CHANGES_REQUESTED').length
    },
    ...(checks
      ? {
          checks: {
            state: checks.state,
            sha: checks.sha,
            satisfied: checks.satisfied,
            stale: checks.stale,
            fetchedAt: checks.fetchedAt ?? new Date().toISOString()
          }
        }
      : {}),
    fetchedAt: new Date().toISOString()
  }
  const prev = ticket.pr || {}
  const changed =
    prev.state !== next.state ||
    prev.isDraft !== next.isDraft ||
    prev.headSha !== next.headSha ||
    prev.reviewDecision !== next.reviewDecision ||
    prev.mergeable !== next.mergeable ||
    JSON.stringify(prev.checks?.state ?? null) !== JSON.stringify(next.checks?.state ?? null) ||
    JSON.stringify(prev.reviews ?? null) !== JSON.stringify(next.reviews)
  // Derive the new stage against the updated ticket snapshot.
  const preview = { ...ticket, pr: next }
  const rs = reviewStateOf(preview)
  const updated = await patchTicketEvent(
    ctx,
    config,
    ticket.id,
    { pr: { ...next, reviewState: rs } },
    changed ? 'pr_refreshed' : 'pr_checked',
    {
      stage: rs.stage,
      stale: rs.stale,
      changed
    }
  )
  if (changed && (rs.stage === 'mergeable' || rs.stage === 'checks-failed' || rs.stage === 'review-ready')) {
    try {
      const { notifyHuman } = await import('./notify.ts')
      const texts: Record<string, string> = {
        mergeable: 'PR #' + ticket.prNumber + ' 已可合并（checks/评审通过），等待人工合并决策',
        'review-ready': 'PR #' + ticket.prNumber + ' 已通过 checks，等待人工评审/合并',
        'checks-failed':
          'PR #' +
          ticket.prNumber +
          ' 的 CI 未通过（' +
          (ticket.pr?.feedback?.failedChecks || []).join('; ') +
          '），' +
          (policyOf(config) && ticketPolicy(config).autonomy.autoRework ? '将自动返工' : '需要处理')
      }
      await notifyHuman(ctx, config, {
        kind: rs.stage,
        ticketId: ticket.id,
        title: ticket.title,
        text: '工单 ' + ticket.id + '：' + (texts[rs.stage] || rs.stage),
        signature: ticket.id + ':' + String(next.headSha || ticket.prNumber) + ':' + rs.stage
      })
    } catch {}
  }
  return { ticketId: ticket.id, changed, stage: rs.stage, stale: rs.stale, ticket: updated }
}

/** Poll every settled ticket that has an open PR and refresh its PR facts. Bounded, best-effort. */
export async function refreshOpenPrs(
  ctx: any,
  config: any = {},
  deps: any = {}
): Promise<{ refreshed: number; changed: number; errors: number }> {
  const policy = ticketPolicy(config)
  if (!policy.enabled) return { refreshed: 0, changed: 0, errors: 0 }
  const data = await readState(ctx, config)
  const candidates = data.tickets.filter(
    (t: any) => (t.state === 'done' || t.state === 'failed') && t.prNumber && t.pr?.state !== 'merged' && t.pr?.state !== 'closed'
  )
  let refreshed = 0
  let changed = 0
  let errors = 0
  for (const t of candidates.slice(-20)) {
    try {
      const res = await refreshTicketPr(ctx, config, t.id, deps)
      refreshed++
      if (res.changed) changed++
    } catch {
      errors++
    }
  }
  return { refreshed, changed, errors }
}

/** Whether a ticket's PR feedback warrants an automatic rework round (feature-gated by autonomy). */
export function shouldAutoRework(_ticket: any, stage: string, reasons: string[]): boolean {
  if (!['checks-failed', 'checks-waiting'].includes(stage) && !reasons.some((r) => /changes requested/i.test(r))) return false
  if (stage === 'checks-waiting') return false // wait for CI to settle before reworking
  return true
}

export interface AutoReworkResult {
  queued: boolean
  rounds: number
  escalated: boolean
  reason?: string
}

/**
 * L3 auto-repair loop: when autonomy.autoRework is on and the PR feedback requires changes, queue a
 * rework round with structured feedback. Bounded by maxReworkRounds; over the limit escalates to the
 * human (notification) instead of looping forever. Deduped by PR head + stage.
 */
export async function maybeAutoRework(ctx: any, config: any, ticketId: string): Promise<AutoReworkResult> {
  const policy = ticketPolicy(config)
  const auto = policy.autonomy
  const ticket = await getTicket(ctx, config, ticketId)
  if (!auto.autoRework) return { queued: false, rounds: 0, escalated: false, reason: 'autoRework disabled' }
  const rs = reviewStateOf(ticket)
  if (!shouldAutoRework(ticket, rs.stage, rs.reasons))
    return { queued: false, rounds: 0, escalated: false, reason: 'no actionable feedback (stage ' + rs.stage + ')' }
  const rounds = Number(ticket.autoReworkRounds ?? 0)
  if (rounds >= auto.maxReworkRounds) {
    try {
      const { notifyHuman } = await import('./notify.ts')
      await notifyHuman(ctx, config, {
        kind: 'escalate',
        ticketId: ticket.id,
        title: ticket.title,
        text:
          '工单 ' +
          ticket.id +
          ' 已自动返工 ' +
          rounds +
          ' 轮仍未通过（' +
          (rs.reasons.join('; ') || rs.stage) +
          '），达到 ticketMaxReworkRounds=' +
          auto.maxReworkRounds +
          '，请人工裁决',
        signature: ticket.id + ':' + String(ticket.pr?.headSha || ticket.prNumber) + ':escalate'
      })
    } catch {}
    try {
      await patchTicketEvent(
        ctx,
        config,
        ticketId,
        { rework: { ...(ticket.rework || {}), escalatedAt: new Date().toISOString() } },
        'auto_rework_escalated',
        { rounds, max: auto.maxReworkRounds }
      )
    } catch {}
    return { queued: false, rounds, escalated: true, reason: 'maxReworkRounds reached' }
  }
  const signature = String(ticket.pr?.headSha || '') + ':' + rs.stage
  if (ticket.rework?.context?.signature === signature)
    return { queued: false, rounds, escalated: false, reason: 'already auto-reworked for this head/stage' }
  const reason = '自动返工：PR 反馈需要修改（' + (rs.reasons.join('; ') || rs.stage) + '）'
  const withContext = {
    active: true,
    at: new Date().toISOString(),
    reason,
    context: {
      ...(ticket.pr?.feedback || {}),
      signature,
      rounds: rounds + 1
    }
  }
  // Reuse reworkTicket's state transition, then attach structured context.
  const { reworkTicket } = await import('./ticket-store.ts')
  await reworkTicket(ctx, config, ticketId, { reason })
  await patchTicketEvent(ctx, config, ticketId, { rework: withContext, autoReworkRounds: rounds + 1 }, 'auto_rework_queued', {
    stage: rs.stage,
    rounds: rounds + 1
  })
  try {
    const { queueTicketRun } = await import('./tickets.ts')
    queueTicketRun(ctx, config, ticketId)
  } catch {}
  // Record the decision on the parent epic when present.
  if (ticket.parent) {
    try {
      const { recordEpicDecision } = await import('./ticket-store.ts')
      await recordEpicDecision(ctx, config, ticket.parent, 'auto rework ' + ticket.id + ': ' + reason.slice(0, 160))
    } catch {}
  }
  return { queued: true, rounds: rounds + 1, escalated: false, reason }
}

/** Refresh all open PRs, then run the auto-repair decision for tickets that need it. */
export async function refreshAndAutoRework(
  ctx: any,
  config: any = {},
  deps: any = {}
): Promise<{ refreshed: number; changed: number; errors: number; reworked: number; escalated: number }> {
  const base = await refreshOpenPrs(ctx, config, deps)
  let reworked = 0
  let escalated = 0
  const data = await readState(ctx, config)
  for (const t of data.tickets.filter((x: any) => (x.state === 'done' || x.state === 'failed') && x.prNumber)) {
    try {
      const res = await maybeAutoRework(ctx, config, t.id)
      if (res.queued) reworked++
      if (res.escalated) escalated++
    } catch {}
  }
  return { ...base, reworked, escalated }
}
