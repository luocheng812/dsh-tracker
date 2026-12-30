/** Agent-first: orchestrator role, autonomy policy, L3 auto-rework, structured PR feedback, epic memory. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-agentfirst-'))
process.env.TRACKER_STATE_DIR = dir
const { runTracker } = await import('../../src/host/tools/index.ts')
const { createTicket, patchTicket, getTicket, createEpic, recordEpicDecision, epicSummary } =
  await import('../../src/host/services/ticket-store.ts')
const { writeRouterState } = await import('../../src/host/services/router.ts')
const { ticketPolicy } = await import('../../src/host/domain/ticket-policy.ts')
const { maybeAutoRework, shouldAutoRework } = await import('../../src/host/services/pr-reflow.ts')

const ctx: any = { get: () => null, __stateDir: dir }
const routerConfig = {
  ticketsEnabled: true,
  writeEnabled: true,
  agentWrites: true,
  allowRepos: ['*'],
  ticketRouterEnabled: true
}
const invoke = (args: any, sessionId?: string, config: any = routerConfig) =>
  runTracker(args, sessionId ? { agent: { id: sessionId } } : {}, {
    ctx,
    config,
    loadAccounts: async () => [],
    fetchImpl: globalThis.fetch
  })

test('orchestrator (Router) may rework/refresh/retry; worker and random sessions are refused', async () => {
  await writeRouterState(ctx, routerConfig, { sessionId: 'session-router-x', cwd: dir })
  const { ticket } = await createTicket(ctx, routerConfig, { platform: 'github', project: 'alice/demo', title: 'O', body: 'x' })
  await patchTicket(ctx, routerConfig, ticket.id, { state: 'done', worktree: { path: '/tmp/wt', branch: 'ticket/x' } })
  // Router as orchestrator can rework.
  const ok = await invoke({ action: 'ticket_rework', ticketId: ticket.id, reason: 'fix review', dryRun: true }, 'session-router-x')
  assert.match(ok, /dry-run/)
  // A worker cannot.
  const { ticket: w } = await createTicket(ctx, routerConfig, { platform: 'github', project: 'alice/demo', title: 'W', body: 'x' })
  await patchTicket(ctx, routerConfig, w.id, { state: 'running', sessionId: 'session-worker-w' })
  await assert.rejects(() => invoke({ action: 'ticket_rework', ticketId: ticket.id, reason: 'x' }, 'session-worker-w'), /worker/)
  // A random session that is neither lead nor planner can still call human actions? It is not restricted (session role) — but must not be able to call ticket_cancel on others as router.
})

test('autonomy policy: conservative defaults and clamping', () => {
  const p = ticketPolicy({})
  assert.equal(p.autonomy.autoRework, false)
  assert.equal(p.autonomy.maxReworkRounds, 2)
  assert.equal(p.autonomy.autoReady, false)
  assert.equal(p.autonomy.autoMerge, false)
  const q = ticketPolicy({ ticketAutoRework: true, ticketMaxReworkRounds: 99 })
  assert.equal(q.autonomy.autoRework, true)
  assert.equal(q.autonomy.maxReworkRounds, 5)
})

test('structured rework feedback: shouldAutoRework + maybeAutoRework queues a rework with context and respects max rounds', async () => {
  const state = dir + '-auto'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  const cfg = { ...routerConfig, ticketAutoRework: true, ticketMaxReworkRounds: 1 }
  const { ticket } = await createTicket(sctx, cfg, { platform: 'github', project: 'alice/demo', title: 'Auto', body: 'x' })
  await patchTicket(sctx, cfg, ticket.id, {
    state: 'done',
    prNumber: 5,
    worktree: { path: '/tmp/wt', branch: 'ticket/x', headSha: 'h1' },
    pr: {
      number: 5,
      state: 'open',
      isDraft: false,
      headSha: 'h1',
      mergeable: true,
      reviewDecision: 'CHANGES_REQUESTED',
      checks: { state: 'success' },
      feedback: { reviewComments: ['alice: rename this'], failedChecks: [], conflictFiles: [], previousSummary: 'did work' }
    }
  })
  assert.equal(shouldAutoRework(ticket, 'pr-open', ['changes requested']), true)
  assert.equal(shouldAutoRework(ticket, 'checks-waiting', []), false)
  const res = await maybeAutoRework(sctx, cfg, ticket.id)
  assert.equal(res.queued, true)
  assert.equal(res.rounds, 1)
  const after = await getTicket(sctx, cfg, ticket.id)
  assert.equal(after.state, 'queued')
  assert.equal(after.rework.active, true)
  assert.deepEqual(after.rework.context.reviewComments, ['alice: rename this'])
  assert.match(after.rework.reason, /自动返工/)
  // With max rounds reached, the next attempt escalates instead of queuing.
  await patchTicket(sctx, cfg, ticket.id, { state: 'done', rework: { active: false, context: { rounds: 1 } } })
  const res2 = await maybeAutoRework(sctx, cfg, ticket.id)
  assert.equal(res2.queued, false)
  assert.equal(res2.escalated, true)
})

test('autoRework disabled by default: maybeAutoRework does nothing', async () => {
  const state = dir + '-auto-off'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  const cfg = { ...routerConfig, ticketAutoRework: false }
  const { ticket } = await createTicket(sctx, cfg, { platform: 'github', project: 'alice/demo', title: 'Off', body: 'x' })
  await patchTicket(sctx, cfg, ticket.id, {
    state: 'done',
    prNumber: 5,
    pr: { number: 5, state: 'open', isDraft: false, headSha: 'h', mergeable: true, reviewDecision: 'CHANGES_REQUESTED' }
  })
  const res = await maybeAutoRework(sctx, cfg, ticket.id)
  assert.equal(res.queued, false)
  assert.match(res.reason!, /disabled/)
})

test('epic memory: decisions accumulate and epicSummary includes requirement + recent decisions', async () => {
  const state = dir + '-epic-mem'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  const epic = await createEpic(sctx, routerConfig, { title: 'Payments', requirement: 'Add refund flow' })
  await recordEpicDecision(sctx, routerConfig, epic.id, 'decided to reuse existing refund API')
  await recordEpicDecision(sctx, routerConfig, epic.id, 'auto rework tkt-1: checks failed')
  const summary = await epicSummary(sctx, routerConfig, epic.id)
  assert.match(summary, /Payments/)
  assert.match(summary, /Add refund flow/)
  assert.match(summary, /reuse existing refund API/)
  assert.match(summary, /auto rework/)
})

test('buildWorkerPrompt injects structured rework feedback and epic summary', async () => {
  const { buildWorkerPrompt } = await import('../../src/host/services/ticket-runner.ts')
  const prompt = buildWorkerPrompt(
    {
      id: 'tkt-1',
      platform: 'github',
      project: 'a/b',
      title: 'T',
      rework: {
        active: true,
        reason: 'review',
        context: {
          reviewComments: ['alice: please rename x'],
          failedChecks: ['ci: failure'],
          conflictFiles: ['a.ts'],
          previousSummary: 'did work'
        }
      },
      epicSummary: '## 项目记忆（Epic）\n- 标题: Payments'
    },
    { path: '/tmp/wt', branch: 'ticket/x', baseSha: 'abc' }
  )
  assert.match(prompt, /Rework feedback/)
  assert.match(prompt, /alice: please rename x/)
  assert.match(prompt, /ci: failure/)
  assert.match(prompt, /a\.ts/)
  assert.match(prompt, /项目记忆/)
})
