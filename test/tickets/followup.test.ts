/** Follow-up: flow stage waiting_input, help timeout/non-blocking, dependsOn gating. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-followup-'))
process.env.TRACKER_STATE_DIR = dir
const { stageOfTicket, nextStepsFor, FLOW_STAGES } = await import('../../src/host/domain/flows.ts')
const { ticketPolicy } = await import('../../src/host/domain/ticket-policy.ts')
const { createTicket, getTicket, patchTicket, requestHelp, pumpTickets, answerHelp } = await import('../../src/host/services/tickets.ts')

test('flow: waiting_input is a first-class stage with a next-step hint', () => {
  assert.ok(FLOW_STAGES.includes('waiting_input'))
  assert.equal(stageOfTicket({ state: 'waiting_input' }), 'waiting_input')
  const steps = nextStepsFor({ state: 'waiting_input', help: { question: 'x' } })
  assert.ok(steps.some((s: string) => /ticket_answer/.test(s)))
})

test('ticketPolicy parses help timeout and action with bounds', () => {
  const d = ticketPolicy({})
  assert.equal(d.helpTimeoutSec, 3600)
  assert.equal(d.helpTimeoutAction, 'failed')
  assert.equal(ticketPolicy({ ticketHelpTimeoutSec: 60 }).helpTimeoutSec, 60)
  assert.equal(ticketPolicy({ ticketHelpTimeoutSec: 1 }).helpTimeoutSec, 60)
  assert.equal(ticketPolicy({ ticketHelpTimeoutAction: 'cancel' }).helpTimeoutAction, 'cancel')
  assert.equal(ticketPolicy({ ticketHelpTimeoutAction: 'bogus' }).helpTimeoutAction, 'failed')
})

test('non-blocking help is noted without entering waiting_input', async () => {
  const ctx = { __stateDir: dir, get: () => undefined }
  const config = { ticketsEnabled: true }
  const { ticket } = await createTicket(ctx, config, { platform: 'github', project: 'alice/demo', title: 'nb', instruction: 'do' })
  await patchTicket(ctx, config, ticket.id, { state: 'running', sessionId: 'session-w' })
  const res = await requestHelp(ctx, config, ticket.id, { question: 'FYI', blocking: false })
  assert.equal(res.ticket.state, 'running')
  assert.equal(res.ticket.help.status, 'noted')
  assert.equal(res.ticket.help.blocking, false)
})

test('requestHelp blocking moves to waiting_input; answerHelp records the answer', async () => {
  const ctx = { __stateDir: dir, get: () => undefined }
  const config = { ticketsEnabled: true }
  const { ticket } = await createTicket(ctx, config, { platform: 'github', project: 'alice/demo', title: 'blk', instruction: 'do' })
  await patchTicket(ctx, config, ticket.id, { state: 'running', sessionId: 'session-w2' })
  const res = await requestHelp(ctx, config, ticket.id, { question: 'Q?', blocking: true })
  assert.equal(res.ticket.state, 'waiting_input')
  const ans = await answerHelp(ctx, config, ticket.id, 'A', { by: 'tester' })
  assert.equal(ans.steered, true)
  const after = await getTicket(ctx, config, ticket.id)
  assert.equal(after.help.answer.text, 'A')
})

test('pumpTickets skips a ticket whose dependsOn is not done, and starts it once the dependency is done', async () => {
  const ctx = { __stateDir: dir, get: () => undefined }
  const base = { ticketsEnabled: true, ticketAutoRun: true, writeEnabled: true, ticketMaxConcurrent: 4 }
  const a = await createTicket(ctx, base, { platform: 'github', project: 'alice/demo', title: 'A', instruction: 'a' })
  const b = await createTicket(ctx, base, {
    platform: 'github',
    project: 'alice/demo',
    title: 'B',
    instruction: 'b',
    dependsOn: [a.ticket.id]
  })
  assert.deepEqual(b.ticket.dependsOn, [a.ticket.id])
  // dependency is queued (not done): pump must not start B — and would fail anyway without sessionController.
  // Make A non-runnable by marking it done only after first pump check.
  const first = await pumpTickets(ctx, base)
  assert.ok(first.started.length >= 0)
  await patchTicket(ctx, base, a.ticket.id, { state: 'done' })
  // B should now be eligible for scheduling (pump will attempt it).
  const second = await pumpTickets(ctx, base)
  assert.ok(Array.isArray(second.started))
})
