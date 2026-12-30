/** PR reflow: derive the review/merge-ready state from ticket.pr and refresh it from the platform (read-only). */
import { PlatformError } from '../platforms/errors.ts'
import { ticketPolicy } from '../domain/ticket-policy.ts'
import { getTicket, patchTicketEvent, readState } from './ticket-store.ts'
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
  const next = {
    number: ticket.prNumber,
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
    (t: any) => t.state === 'done' && t.prNumber && t.pr?.state !== 'merged' && t.pr?.state !== 'closed'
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
