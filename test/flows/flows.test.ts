/** Flow derivation tests (#6): stageOfTicket, nextStepsFor, buildFlow, flowInstruction. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildFlow, stageOfTicket, nextStepsFor, FLOW_STAGES } from '../../src/host/domain/flows.ts'
// flowInstruction lives in the route module (lead-owned); skip only that block if it is not present yet.
let flowInstruction: ((issue: any, comments?: any) => string) | null = null
try {
  const mod: any = await import('../../src/host/routes/flow.ts')
  if (typeof mod.flowInstruction === 'function') flowInstruction = mod.flowInstruction
} catch {}
const flowInstructionTest = flowInstruction ? test : test.skip

test('stageOfTicket derives stages from durable ticket fields only', () => {
  assert.equal(stageOfTicket({ state: 'queued' }), 'queued')
  assert.equal(stageOfTicket({ state: 'running' }), 'running')
  assert.equal(stageOfTicket({ state: 'failed' }), 'failed')
  assert.equal(stageOfTicket({ state: 'cancelled' }), 'cancelled')
  assert.equal(stageOfTicket({ state: 'done' }), 'awaiting-pr')
  assert.equal(stageOfTicket({ state: 'done', prNumber: 7 }), 'pr-open')
  assert.equal(stageOfTicket({ state: 'done', prNumber: 7, cleanup: { done: true } }), 'cleaned')
  assert.equal(stageOfTicket({ state: 'running', verification: { ok: false } }), 'verification-failed')
  assert.equal(FLOW_STAGES.includes('stale-stage'), false)
  assert.ok(FLOW_STAGES.includes('pr-open'))
})

test('nextStepsFor: no auto-merge; draft PR -> pull_ready, ready -> human pull_merge', () => {
  const queued = nextStepsFor({ state: 'queued', approved: true })
  assert.ok(queued.some((s) => /ticket_run/.test(s)))
  const mention = nextStepsFor({ state: 'queued', requiresApproval: true, approved: false })
  assert.ok(mention.some((s) => /不可信/.test(s)))
  const draft = nextStepsFor(
    { state: 'done', prNumber: 7 },
    { ready: false, blockers: ['draft'], warnings: [] },
    { number: 7, isDraft: true, state: 'open' }
  )
  assert.ok(draft.some((s) => /pull_ready/.test(s)))
  assert.ok(draft.some((s) => /阻塞: draft/.test(s)))
  const ready = nextStepsFor(
    { state: 'done', prNumber: 7 },
    { ready: true, uncertain: false, blockers: [], warnings: [] },
    { number: 7, isDraft: false, state: 'open' }
  )
  assert.ok(ready.some((s) => /pull_merge/.test(s)))
  assert.ok(ready.some((s) => /不会被自动执行/.test(s)))
  const merged = nextStepsFor({ state: 'done', prNumber: 7 }, null, { number: 7, state: 'merged', mergedAt: '2026-01-01' })
  assert.ok(merged.some((s) => /已合并/.test(s)))
  const noPr = nextStepsFor({ state: 'done' })
  assert.ok(noPr.some((s) => /没有 PR/.test(s)))
  const verifyFail = nextStepsFor({ state: 'failed', verification: { ok: false, command: 'pnpm run check' } })
  assert.ok(verifyFail.some((s) => /验收命令失败/.test(s)))
})

test('buildFlow carries issue, ticket, branch/worktree, session, PR, readiness, nextSteps and timeline', () => {
  const ticket = {
    id: 'tkt-1',
    platform: 'github',
    project: 'alice/demo',
    number: 5,
    title: 'Fix bug',
    state: 'done',
    trigger: 'manual',
    attempts: 1,
    prNumber: 77,
    prUrl: 'https://github.com/alice/demo/pull/77',
    sessionId: 'session-1',
    worktree: { branch: 'ticket/tkt-1', path: 'C:/state/worktrees/tkt-1' },
    commits: 1,
    verification: { ok: true, command: 'pnpm run check' },
    cleanup: { done: true },
    history: [{ at: '2026-01-01T00:00:00Z', state: 'queued', note: 'created (manual)' }]
  }
  const pull = {
    number: 77,
    state: 'open',
    isDraft: false,
    webUrl: 'https://github.com/alice/demo/pull/77',
    head: { sha: 'abc' },
    mergeable: true,
    mergeableState: 'clean',
    reviewDecision: 'APPROVED'
  }
  const readiness = {
    ready: true,
    uncertain: false,
    blockers: [],
    warnings: [],
    checks: { state: 'success' },
    reviews: { total: 1, approved: 1, changesRequested: 0 },
    unresolvedReviewComments: 0
  }
  const issue = {
    number: 5,
    title: 'Fix bug',
    state: 'open',
    labels: [],
    milestone: { number: 1, title: 'M' },
    webUrl: 'https://github.com/alice/demo/issues/5'
  }
  const flow = buildFlow(ticket, { pull, readiness, issue })
  assert.equal(flow.ticketId, 'tkt-1')
  assert.equal(flow.stage, 'pr-ready')
  assert.equal(flow.issue.number, 5)
  assert.equal(flow.issue.milestone.title, 'M')
  assert.equal(flow.branch, 'ticket/tkt-1')
  assert.equal(flow.sessionId, 'session-1')
  assert.equal(flow.pr.number, 77)
  assert.equal(flow.pr.headSha, 'abc')
  assert.equal(flow.readiness.ready, true)
  assert.equal(flow.timeline.length, 1)
  assert.equal(flow.ticket.verification.ok, true)
  assert.equal(flow.ticket.cleanup.done, true)
  assert.ok(flow.nextSteps.length > 0)
  // no live data: derived from ticket only, no invented PR state
  const offline = buildFlow(ticket)
  assert.equal(offline.stage, 'cleaned')
  assert.deepEqual(offline.pr, { number: 77, url: ticket.prUrl, state: null, isDraft: null })
  assert.equal(offline.readiness, null)
  assert.equal(buildFlow(null).ticketId, null)
})

flowInstructionTest('flowInstruction includes issue body and recent comments, bounded, and keeps issue numbers', () => {
  const issue = { number: 5, title: 'Fix bug', body: 'The login fails' }
  const text = (flowInstruction as (issue: any, comments?: any) => string)(issue, {
    items: [{ author: { login: 'bob' }, createdAt: '2026-01-01', body: 'try this' }]
  })
  assert.match(text, /Issue #5 Fix bug/)
  assert.match(text, /The login fails/)
  assert.match(text, /@bob/)
  assert.match(text, /try this/)
  assert.ok(text.length <= 4000)
  assert.equal((flowInstruction as (issue: any, comments?: any) => string)(issue, []).includes('最近评论'), false)
})
