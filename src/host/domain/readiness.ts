/** Advisory PR merge-readiness summary (read-only). Shared by the tool, the Host route and the UI. */
import type { Readiness } from '../../shared/contracts.ts'

export interface ReadinessInput {
  pull?: any
  checks?: any
  reviews?: any
  reviewComments?: any
}

/**
 * Codes are stable machine-readable strings; callers translate them. Advisory only — never blocks
 * a merge by itself, and never claims a gate is satisfied when the data is unknown.
 */
export function summarizeReadiness({ pull, checks = null, reviews = [], reviewComments = [] }: ReadinessInput = { pull: null }): Readiness {
  const blockers: string[] = []
  const warnings: string[] = []
  if (!pull)
    return {
      ready: false,
      blockers: ['no-pull'],
      warnings,
      mergeable: null,
      mergeableState: null,
      reviewDecision: null,
      checks: null,
      reviews: { total: 0, approved: 0, changesRequested: 0 },
      unresolvedReviewComments: 0
    }
  if (pull.state !== 'open') blockers.push('not-open')
  if (pull.isDraft === true) blockers.push('draft')
  if (pull.mergeable === false) blockers.push('merge-conflict')
  else if (pull.mergeable === null || pull.mergeable === undefined) warnings.push('mergeable-unknown')
  if (pull.mergeableState === 'blocked') blockers.push('merge-blocked')
  else if (pull.mergeableState === 'dirty') blockers.push('merge-dirty')
  else if (pull.mergeableState === 'behind') warnings.push('behind-base')
  if (pull.reviewDecision === 'CHANGES_REQUESTED') blockers.push('review-changes-requested')
  else if (pull.reviewDecision === 'REVIEW_REQUIRED') blockers.push('review-required')
  else if (pull.reviewDecision === null || pull.reviewDecision === undefined) warnings.push('review-decision-unknown')

  const checkList = Array.isArray(checks?.checks) ? checks.checks : []
  if (!checks) blockers.push('checks-missing')
  else if (checks.state === 'none' || checkList.length === 0) blockers.push('checks-none')
  else if (checks.state === 'failure') blockers.push('checks-failure')
  else if (checks.state !== 'success') blockers.push('checks-pending')
  // stale = the checks belong to a different SHA than the PR head we were just given.
  if (checks && checks.stale === true) blockers.push('checks-stale')
  else if (checks && checks.sha && pull.head?.sha && checks.sha !== pull.head.sha) blockers.push('checks-stale')
  if (Array.isArray(checks?.missing) && checks.missing.length) blockers.push('checks-required-missing')
  else if (checks && checks.satisfied === false && checks.state === 'success' && checks.stale !== true)
    blockers.push('checks-satisfied-false')
  if (checks && checks.requiredKnown === false) warnings.push('required-checks-unknown')

  const reviewList: any[] = Array.isArray(reviews) ? reviews : Array.isArray(reviews?.items) ? reviews.items : []
  const reviewSummary = { total: reviewList.length, approved: 0, changesRequested: 0 }
  for (const r of reviewList) {
    const state = String(r?.state ?? '').toUpperCase()
    if (state === 'APPROVED') reviewSummary.approved++
    if (state === 'CHANGES_REQUESTED') reviewSummary.changesRequested++
  }
  if (reviewSummary.changesRequested > 0 && pull.reviewDecision !== 'CHANGES_REQUESTED') blockers.push('reviews-changes-requested')

  const commentList: any[] = Array.isArray(reviewComments)
    ? reviewComments
    : Array.isArray(reviewComments?.items)
      ? reviewComments.items
      : []
  const unresolved = commentList.filter((c) => c?.resolved === false).length
  if (unresolved > 0) blockers.push('review-comments-unresolved')

  return {
    ready: blockers.length === 0,
    uncertain: blockers.length === 0 && warnings.length > 0,
    blockers,
    warnings,
    mergeable: pull.mergeable === undefined ? null : pull.mergeable,
    mergeableState: pull.mergeableState ?? null,
    reviewDecision: pull.reviewDecision ?? null,
    checks: checks
      ? {
          state: checks.state ?? 'none',
          sha: checks.sha ?? '',
          satisfied: checks.satisfied === true,
          stale: checks.stale === true,
          requiredKnown: checks.requiredKnown !== false,
          required: checks.required ?? [],
          missing: checks.missing ?? []
        }
      : null,
    reviews: reviewSummary,
    unresolvedReviewComments: unresolved
  }
}
