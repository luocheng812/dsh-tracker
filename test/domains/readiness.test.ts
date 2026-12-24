/** Advisory PR readiness summary: pure logic, no I/O. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { summarizeReadiness } from '../../src/host/domain/readiness.ts'

const basePull = {
  state: 'open',
  isDraft: false,
  mergeable: true,
  mergeableState: 'clean',
  reviewDecision: 'APPROVED',
  head: { sha: 'abc' }
}
const baseChecks = {
  sha: 'abc',
  state: 'success',
  checks: [{ name: 'ci', status: 'completed', conclusion: 'success' }],
  requiredKnown: true,
  required: ['ci'],
  missing: [],
  satisfied: true,
  stale: false
}
const approvedReview = { items: [{ id: '1', state: 'APPROVED' }] }

test('summarizeReadiness is ready only with an open non-draft PR, all checks green, no required gaps and no changes requested', () => {
  const value = summarizeReadiness({ pull: basePull, checks: baseChecks, reviews: approvedReview, reviewComments: { items: [] } })
  assert.equal(value.ready, true)
  assert.deepEqual(value.blockers, [])
  assert.deepEqual(value.warnings, [])
  assert.equal(value.reviews.approved, 1)
  assert.equal(value.checks?.satisfied, true)
})

test('state=none / no checks is a blocker, not a pass; pending and failure also block', () => {
  for (const checks of [
    { sha: 'abc', state: 'none', checks: [], requiredKnown: false, satisfied: false, stale: false },
    { sha: 'abc', state: 'pending', checks: [{ name: 'ci', status: 'in_progress' }], requiredKnown: false, satisfied: false, stale: false },
    { sha: 'abc', state: 'failure', checks: [{ name: 'ci', conclusion: 'failure' }], requiredKnown: false, satisfied: false, stale: false }
  ]) {
    const value = summarizeReadiness({ pull: basePull, checks, reviews: approvedReview })
    assert.equal(value.ready, false)
    assert.ok(
      value.blockers.some((b) => b.startsWith('checks-')),
      JSON.stringify(value.blockers)
    )
  }
  const none = summarizeReadiness({ pull: basePull, checks: { sha: 'abc', state: 'none', checks: [], requiredKnown: false } })
  assert.ok(none.blockers.includes('checks-none'))
})

test('stale checks (wrong SHA or stale flag) block even when the old SHA was green', () => {
  const bySha = summarizeReadiness({ pull: { ...basePull, head: { sha: 'newsha' } }, checks: baseChecks, reviews: approvedReview })
  assert.ok(bySha.blockers.includes('checks-stale'))
  assert.equal(bySha.ready, false)
  const byFlag = summarizeReadiness({ pull: basePull, checks: { ...baseChecks, stale: true }, reviews: approvedReview })
  assert.ok(byFlag.blockers.includes('checks-stale'))
})

test('required checks: missing names block; unknown required access is only a warning, never fabricated', () => {
  const missing = summarizeReadiness({
    pull: basePull,
    checks: { ...baseChecks, required: ['ci', 'lint'], missing: ['lint'], satisfied: false }
  })
  assert.ok(missing.blockers.includes('checks-required-missing'))
  const unknown = summarizeReadiness({
    pull: basePull,
    checks: { ...baseChecks, requiredKnown: false, required: [], missing: [], satisfied: true }
  })
  assert.equal(unknown.ready, true)
  assert.ok(unknown.warnings.includes('required-checks-unknown'))
})

test('mergeability, review decision, draft and unresolved comments each block; unknown is only a warning', () => {
  const cases: [any, string][] = [
    [{ ...basePull, isDraft: true }, 'draft'],
    [{ ...basePull, state: 'closed' }, 'not-open'],
    [{ ...basePull, mergeable: false }, 'merge-conflict'],
    [{ ...basePull, mergeableState: 'blocked' }, 'merge-blocked'],
    [{ ...basePull, reviewDecision: 'CHANGES_REQUESTED' }, 'review-changes-requested'],
    [{ ...basePull, reviewDecision: 'REVIEW_REQUIRED' }, 'review-required']
  ]
  for (const [pull, code] of cases) {
    const value = summarizeReadiness({ pull, checks: baseChecks, reviews: approvedReview })
    assert.ok(value.blockers.includes(code), code + ' expected in ' + JSON.stringify(value.blockers))
    assert.equal(value.ready, false)
  }
  const unknown = summarizeReadiness({
    pull: { ...basePull, mergeable: null, reviewDecision: null, mergeableState: null },
    checks: baseChecks,
    reviews: []
  })
  assert.equal(unknown.ready, true)
  assert.ok(unknown.warnings.includes('mergeable-unknown'))
  assert.ok(unknown.warnings.includes('review-decision-unknown'))
  const unresolved = summarizeReadiness({
    pull: basePull,
    checks: baseChecks,
    reviews: approvedReview,
    reviewComments: { items: [{ resolved: false }, { resolved: null }] }
  })
  assert.ok(unresolved.blockers.includes('review-comments-unresolved'))
  assert.equal(unresolved.unresolvedReviewComments, 1)
  const changes = summarizeReadiness({ pull: basePull, checks: baseChecks, reviews: { items: [{ state: 'CHANGES_REQUESTED' }] } })
  assert.ok(changes.blockers.includes('reviews-changes-requested'))
})

test('no pull / missing checks never report ready', () => {
  assert.equal(summarizeReadiness({ pull: null }).ready, false)
  const noChecks = summarizeReadiness({ pull: basePull, checks: null })
  assert.ok(noChecks.blockers.includes('checks-missing'))
  assert.equal(noChecks.checks, null)
})
