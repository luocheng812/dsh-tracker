/** S4: PR review-state derivation + refresh via a mock adapter. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-reflow-'))
process.env.TRACKER_STATE_DIR = dir
const { reviewStateOf, refreshTicketPr } = await import('../../src/host/services/pr-reflow.ts')
const { createTicket, patchTicket, getTicket } = await import('../../src/host/services/ticket-store.ts')
const config = { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'] }

test('reviewStateOf: draft, checks-waiting, checks-failed, review-ready, mergeable, merged, closed, stale', () => {
  assert.equal(reviewStateOf({}).stage, 'none')
  const base = { pr: { number: 1, state: 'open', isDraft: true, headSha: 'h1', checks: null, reviewDecision: null, mergeable: null } }
  assert.equal(reviewStateOf(base).stage, 'pr-draft')
  assert.equal(reviewStateOf({ pr: { ...base.pr, checks: { state: 'pending' } } }).stage, 'checks-waiting')
  assert.equal(reviewStateOf({ pr: { ...base.pr, checks: { state: 'failure' } } }).stage, 'checks-failed')
  assert.equal(
    reviewStateOf({ pr: { ...base.pr, isDraft: false, checks: { state: 'success' }, reviewDecision: 'REVIEW_REQUIRED', mergeable: true } })
      .stage,
    'review-ready'
  )
  assert.equal(
    reviewStateOf({ pr: { ...base.pr, isDraft: false, checks: { state: 'success' }, reviewDecision: 'APPROVED', mergeable: true } }).stage,
    'mergeable'
  )
  assert.equal(reviewStateOf({ pr: { ...base.pr, state: 'merged', mergedAt: 'x' } }).stage, 'merged')
  assert.equal(reviewStateOf({ pr: { ...base.pr, state: 'closed' } }).stage, 'closed')
  const stale = reviewStateOf({
    worktree: { headSha: 'old' },
    pr: { ...base.pr, isDraft: false, checks: { state: 'success' }, reviewDecision: 'APPROVED', mergeable: true, headSha: 'new' }
  })
  assert.equal(stale.stale, true)
})

test('refreshTicketPr writes ticket.pr + events when the adapter reports changes (idempotent on second call)', async () => {
  const state = dir + '-refresh'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  const { ticket } = await createTicket(sctx, config, { platform: 'github', project: 'alice/demo', title: 'PR refresh', body: 'x' })
  await patchTicket(sctx, config, ticket.id, {
    state: 'done',
    prNumber: 7,
    pr: { number: 7, state: 'open', isDraft: true, headSha: 'old' }
  })
  const adapter = {
    async getPull() {
      return {
        number: 7,
        state: 'open',
        isDraft: false,
        mergeable: true,
        mergeableState: 'clean',
        reviewDecision: 'APPROVED',
        head: { sha: 'newsha' },
        mergedAt: null,
        webUrl: 'https://x/pull/7'
      }
    },
    async getPullChecks() {
      return { state: 'success', sha: 'newsha', satisfied: true, stale: false, fetchedAt: 'now' }
    },
    async listReviews() {
      return [{ state: 'APPROVED' }, { state: 'COMMENTED' }]
    }
  }
  const deps = { getRegistry: async () => ({ byPlatform: () => adapter }) }
  const r1 = await refreshTicketPr(sctx, config, ticket.id, deps)
  assert.equal(r1.changed, true)
  assert.equal(r1.stage, 'mergeable')
  const fresh = await getTicket(sctx, config, ticket.id)
  assert.equal(fresh.pr.isDraft, false)
  assert.equal(fresh.pr.headSha, 'newsha')
  assert.equal(fresh.pr.checks.state, 'success')
  assert.equal(fresh.pr.reviews.approved, 1)
  assert.equal(fresh.pr.reviewState.stage, 'mergeable')
  assert.ok((fresh.events || []).some((e: any) => e.type === 'pr_refreshed'))
  const r2 = await refreshTicketPr(sctx, config, ticket.id, deps)
  assert.equal(r2.changed, false)
  assert.ok(((await getTicket(sctx, config, ticket.id)).events || []).some((e: any) => e.type === 'pr_checked'))
})
