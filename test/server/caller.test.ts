/** tracker tool caller-identity limits: worker vs Router vs lead vs owner. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-caller-'))
process.env.TRACKER_STATE_DIR = dir
const { runTracker } = await import('../../src/host/tools/index.ts')
const { createTicket, patchTicket, getTicket } = await import('../../src/host/services/tickets.ts')
const { writeRouterState } = await import('../../src/host/services/router.ts')

const ctx: any = { get: () => null, __stateDir: dir }
const config = {
  ticketsEnabled: true,
  writeEnabled: true,
  agentWrites: true,
  allowRepos: ['*'],
  ticketRouterEnabled: false,
  ticketLeadSessionId: 'session-lead'
}
const execOf = (sessionId?: string) => (sessionId ? { agent: { id: sessionId } } : {})
const invoke = (args: any, sessionId?: string) =>
  runTracker(args, execOf(sessionId), { ctx, config, loadAccounts: async () => [], fetchImpl: globalThis.fetch })
const asError = async (fn: () => Promise<any>) => {
  try {
    await fn()
  } catch (error: any) {
    return error
  }
  assert.fail('expected the call to be rejected')
}

async function makeWorkerTicket(workerSession: string, title = 't') {
  const { ticket } = await createTicket(ctx, config, { platform: 'github', project: 'alice/demo', title, instruction: 'do' })
  await patchTicket(ctx, config, ticket.id, { state: 'running', sessionId: workerSession })
  return ticket.id
}

test('ticket_help is allowed only for the worker session of that ticket', async () => {
  const own = await makeWorkerTicket('session-w1', 'own')
  const other = await makeWorkerTicket('session-w2', 'other')
  const ok = await invoke({ action: 'ticket_help', ticketId: own, question: 'Which?', options: ['A', 'B'] }, 'session-w1')
  assert.match(ok, /ticket_help · 已记录/)
  assert.equal((await getTicket(ctx, config, own)).state, 'waiting_input')
  const otherErr = await asError(() => invoke({ action: 'ticket_help', ticketId: own, question: 'hijack' }, 'session-w2'))
  assert.equal(otherErr.code, 'forbidden')
  assert.match(otherErr.message, /worker session of ticket/)
  const stranger = await asError(() => invoke({ action: 'ticket_help', ticketId: own, question: 'x' }, 'session-stranger'))
  assert.equal(stranger.code, 'forbidden')
  // owner / HTTP-route caller (no exec.agent) is still allowed
  const owner = await invoke({ action: 'ticket_help', ticketId: other, question: 'owner?' })
  assert.match(owner, /ticket_help · 已记录/)
})

test('ticket_answer is allowed only for the Router session or the configured lead session', async () => {
  const id = await makeWorkerTicket('session-w3', 'answer')
  await invoke({ action: 'ticket_help', ticketId: id, question: 'Q?' }, 'session-w3')
  const workerErr = await asError(() => invoke({ action: 'ticket_answer', ticketId: id, answer: 'A' }, 'session-w3'))
  assert.equal(workerErr.code, 'forbidden')
  const randomErr = await asError(() => invoke({ action: 'ticket_answer', ticketId: id, answer: 'A' }, 'session-someone'))
  assert.equal(randomErr.code, 'forbidden')
  assert.match(randomErr.message, /Router session or the human lead session/)
  const lead = await invoke({ action: 'ticket_answer', ticketId: id, answer: 'Lead says A' }, 'session-lead')
  assert.match(lead, /ticket_answer · 已记录并注入/)
  const afterLead = await getTicket(ctx, config, id)
  assert.equal(afterLead.help.answer.text, 'Lead says A')
  // Router detected from persisted router.json
  await writeRouterState(ctx, config, { sessionId: 'session-router-1', cwd: dir })
  const id2 = await makeWorkerTicket('session-w4', 'router answer')
  await invoke({ action: 'ticket_help', ticketId: id2, question: 'Q2?' }, 'session-w4')
  const router = await invoke({ action: 'ticket_answer', ticketId: id2, answer: 'Router says B', by: 'router' }, 'session-router-1')
  assert.match(router, /ticket_answer · 已记录并注入/)
  assert.equal((await getTicket(ctx, config, id2)).help.answer.text, 'Router says B')
})

test('workers and the Router cannot create/run/retry/message tickets; the lead and owner can', async () => {
  const id = await makeWorkerTicket('session-w5', 'human only')
  for (const caller of ['session-w5', 'session-router-1']) {
    const createErr = await asError(() =>
      invoke({ action: 'ticket_create', platform: 'github', project: 'alice/demo', title: 'x' }, caller)
    )
    assert.equal(createErr.code, 'forbidden', caller + ' create')
    const runErr = await asError(() => invoke({ action: 'ticket_run', ticketId: id, dryRun: true }, caller))
    assert.equal(runErr.code, 'forbidden', caller + ' run')
    const retryErr = await asError(() => invoke({ action: 'ticket_retry', ticketId: id, dryRun: true }, caller))
    assert.equal(retryErr.code, 'forbidden', caller + ' retry')
    const msgErr = await asError(() => invoke({ action: 'ticket_message', ticketId: id, message: 'hi' }, caller))
    assert.equal(msgErr.code, 'forbidden', caller + ' message')
    const planErr = await asError(() => invoke({ action: 'ticket_plan', requirement: 'x' }, caller))
    assert.equal(planErr.code, 'forbidden', caller + ' plan')
  }
  // the lead (any non-worker session other than the Router) may create a queued ticket
  const created = await invoke({ action: 'ticket_create', platform: 'github', project: 'alice/demo', title: 'lead made' }, 'session-lead')
  assert.match(created, /ticket_create · 已创建/)
  // a normal human main session (not a worker, not the Router) is allowed too
  const humanCreated = await invoke(
    { action: 'ticket_create', platform: 'github', project: 'alice/demo', title: 'human made' },
    'session-human-main'
  )
  assert.match(humanCreated, /ticket_create · 已创建/)
})

test('ticket_cancel: a worker may cancel only its own ticket; the Router may not cancel at all', async () => {
  const own = await makeWorkerTicket('session-w6', 'own cancel')
  const other = await makeWorkerTicket('session-w7', 'other cancel')
  const cross = await asError(() => invoke({ action: 'ticket_cancel', ticketId: other }, 'session-w6'))
  assert.equal(cross.code, 'forbidden')
  assert.match(cross.message, /only cancel its own ticket/)
  const routerErr = await asError(() => invoke({ action: 'ticket_cancel', ticketId: other }, 'session-router-1'))
  assert.equal(routerErr.code, 'forbidden')
  const routerSelf = await asError(() => invoke({ action: 'ticket_cancel', ticketId: own }, 'session-router-1'))
  assert.equal(routerSelf.code, 'forbidden')
  const ownCancel = await invoke({ action: 'ticket_cancel', ticketId: own }, 'session-w6')
  assert.match(ownCancel, /state: cancelled/)
  const ownerCancel = await invoke({ action: 'ticket_cancel', ticketId: other })
  assert.match(ownerCancel, /state: cancelled/)
})
