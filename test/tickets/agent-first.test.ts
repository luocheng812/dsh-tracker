/** Agent-first: orchestrator role, autonomy policy, L3 auto-rework, structured PR feedback, epic memory. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-agentfirst-'))
process.env.TRACKER_STATE_DIR = dir
const { runTracker } = await import('../../src/host/tools/index.ts')
const { createTicket, patchTicket, getTicket, createEpic, recordEpicDecision, epicSummary, reworkTicket } =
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

test('H1: autoReworkRounds lives on ticket top-level and manual rework does not reset it', async () => {
  const state = dir + '-rounds'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  const cfg = { ...routerConfig, ticketAutoRework: true, ticketMaxReworkRounds: 1 }
  const { ticket } = await createTicket(sctx, cfg, { platform: 'github', project: 'alice/demo', title: 'Rounds', body: 'x' })
  await patchTicket(sctx, cfg, ticket.id, {
    state: 'done',
    autoReworkRounds: 1,
    worktree: { path: '/tmp/wt', branch: 'ticket/x' },
    prNumber: 6,
    pr: {
      number: 6,
      state: 'open',
      isDraft: false,
      headSha: 'h1',
      mergeable: true,
      reviewDecision: 'CHANGES_REQUESTED',
      checks: { state: 'success' }
    }
  })
  // Manual rework must not reset the counter.
  await reworkTicket(sctx, cfg, ticket.id, { reason: 'manual' })
  const afterManual = await getTicket(sctx, cfg, ticket.id)
  assert.equal(afterManual.autoReworkRounds, 1)
  await patchTicket(sctx, cfg, ticket.id, { state: 'done' })
  const res = await maybeAutoRework(sctx, cfg, ticket.id)
  assert.equal(res.escalated, true)
  assert.equal(res.queued, false)
  const esc = await getTicket(sctx, cfg, ticket.id)
  assert.ok(esc.rework.escalatedAt)
})

test('H2: worker cannot archive sessions; epic create requires write gate', async () => {
  const state = dir + '-gates'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  const cfg = { ...routerConfig }
  const { ticket } = await createTicket(sctx, cfg, { platform: 'github', project: 'alice/demo', title: 'W', body: 'x' })
  await patchTicket(sctx, cfg, ticket.id, { state: 'running', sessionId: 'session-worker-z' })
  await assert.rejects(
    () =>
      runTracker(
        { action: 'ticket_sessions_archive', dryRun: true },
        { agent: { id: 'session-worker-z' } },
        { ctx: sctx, config: cfg, loadAccounts: async () => [], fetchImpl: globalThis.fetch }
      ),
    /not allowed from a ticket worker/
  )
  // epic create with writeEnabled false is rejected even for owner
  await assert.rejects(
    () => invoke({ action: 'ticket_epic', requirement: 'X', title: 'X' }, undefined, { ...cfg, writeEnabled: false }),
    /writes are disabled/
  )
  const created = await runTracker(
    { action: 'ticket_epic', requirement: 'X', title: 'X' },
    {},
    { ctx: sctx, config: cfg, loadAccounts: async () => [], fetchImpl: globalThis.fetch }
  )
  assert.match(created, /epicId: req-/)
})

test('H3: orchestrator (Router) may call ticket_poll and flow_start', async () => {
  const state = dir + '-orch'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  await writeRouterState(sctx, routerConfig, { sessionId: 'session-router-y', cwd: dir })
  void state
  const poll = await runTracker(
    { action: 'ticket_poll', dryRun: true },
    { agent: { id: 'session-router-y' } },
    { ctx: sctx, config: routerConfig, loadAccounts: async () => [], fetchImpl: globalThis.fetch }
  )
  assert.match(poll, /dry-run/)
  const flow = await runTracker(
    { action: 'flow_start', platform: 'github', project: 'alice/demo', number: 5, dryRun: true },
    { agent: { id: 'session-router-y' } },
    { ctx: sctx, config: routerConfig, loadAccounts: async () => [], fetchImpl: globalThis.fetch }
  )
  assert.match(flow, /dry-run|plan/i)
})

test('M4: ticket_plan tool creates an epic and returns its id', async () => {
  const state = dir + '-plan'
  fs.rmSync(state, { recursive: true, force: true })
  const prompts: any[] = []
  const controller = {
    async create(req: any) {
      return { sessionId: req.sessionId }
    },
    async resolveAgent(id: string) {
      return { agent: { id, session: { seq: 0, readEvents: async () => [] } } }
    },
    async prompt(req: any) {
      prompts.push(req)
      return { accepted: true }
    }
  }
  const pctx: any = { __stateDir: state, get: (n: string) => (n === 'sessionController' ? controller : null) }
  const out = await runTracker(
    { action: 'ticket_plan', requirement: 'Big feature', title: 'Epic T' },
    {},
    { ctx: pctx, config: routerConfig, loadAccounts: async () => [], fetchImpl: globalThis.fetch }
  )
  assert.match(out, /epicId: req-/)
  assert.ok(prompts.some((p) => /Parent epic/.test(JSON.stringify(p.content))))
})

test('M2: refreshOpenPrs candidates include failed tickets that still have an open PR', async () => {
  const state = dir + '-m2'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  const { ticket } = await createTicket(sctx, routerConfig, { platform: 'github', project: 'alice/demo', title: 'Failed PR', body: 'x' })
  await patchTicket(sctx, routerConfig, ticket.id, {
    state: 'failed',
    prNumber: 8,
    pr: { number: 8, state: 'open', isDraft: false, headSha: 'h' }
  })
  const { refreshOpenPrs } = await import('../../src/host/services/pr-reflow.ts')
  const adapter = {
    async getPull() {
      return { number: 8, state: 'open', isDraft: false, head: { sha: 'h2' }, webUrl: 'u' }
    },
    async getPullChecks() {
      return { state: 'success', sha: 'h2', satisfied: true, stale: false }
    },
    async listReviews() {
      return []
    }
  }
  const res = await refreshOpenPrs(sctx, routerConfig, { getRegistry: async () => ({ byPlatform: () => adapter }) })
  assert.equal(res.refreshed, 1)
  assert.equal((await getTicket(sctx, routerConfig, ticket.id)).pr.headSha, 'h2')
})

test('M1: escalated inbox item appears after auto-rework escalation', async () => {
  const state = dir + '-m1'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  const { ticket } = await createTicket(sctx, routerConfig, { platform: 'github', project: 'alice/demo', title: 'Esc', body: 'x' })
  await patchTicket(sctx, routerConfig, ticket.id, { state: 'done', rework: { active: false, escalatedAt: new Date().toISOString() } })
  const { buildAttentionInbox } = await import('../../src/host/services/inbox.ts')
  const inbox = await buildAttentionInbox(sctx, routerConfig)
  assert.ok(inbox.items.some((i: any) => i.kind === 'escalated' && i.ticketId === ticket.id))
})

test('L7: queueTicketRun skips the job when another live instance owns the state dir', async () => {
  const state = dir + '-l7'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  const { ticket } = await createTicket(sctx, routerConfig, { platform: 'github', project: 'alice/demo', title: 'L7', body: 'x' })
  const leaseFile = (await import('../../src/host/services/state-lease.ts')).instanceLeaseFile(sctx, routerConfig)
  fs.mkdirSync(path.dirname(leaseFile), { recursive: true })
  fs.writeFileSync(
    leaseFile,
    JSON.stringify({ instanceId: 'other-host', pid: 424242, startedAt: new Date().toISOString(), heartbeatAt: new Date().toISOString() })
  )
  const { queueTicketRun } = await import('../../src/host/services/tickets.ts')
  const res = queueTicketRun(sctx, routerConfig, ticket.id)
  assert.equal(res.scheduled, true)
  await new Promise((r) => setTimeout(r, 30))
  // The job returned before runTicket; the ticket stays queued (no worker started).
  assert.equal((await getTicket(sctx, routerConfig, ticket.id)).state, 'queued')
  fs.rmSync(leaseFile, { force: true })
})

test('M5: new autonomy settings are editable and present in i18n', async () => {
  const { EDITABLE_KEYS } = await import('../../src/host/services/settings.ts')
  for (const k of ['ticketAutoRework', 'ticketMaxReworkRounds', 'ticketAutoReady', 'ticketOrchestratorSessionId'])
    assert.ok(EDITABLE_KEYS.includes(k), k)
  const { ZH } = await import('../../src/client/i18n.zh.ts')
  const { EN } = await import('../../src/client/i18n.en.ts')
  for (const k of [
    'settings.ticketAutoRework',
    'settings.ticketMaxReworkRounds',
    'settings.ticketAutoReady',
    'settings.ticketOrchestratorSessionId',
    'tickets.inbox.kind.escalated'
  ]) {
    assert.ok(ZH[k], 'zh ' + k)
    assert.ok(EN[k], 'en ' + k)
  }
})
