/** Router session management, help message format, and ticket help/answer wiring. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-router-'))
process.env.TRACKER_STATE_DIR = dir
const { parseHelpMessage, formatHelpMessage, ensureRouter, readRouterState, routerSeedPrompt } =
  await import('../../src/host/services/router.ts')
const { createTicket, requestHelp, answerHelp, getTicket, patchTicket } = await import('../../src/host/services/tickets.ts')

function fakeCtl() {
  const sessions = new Map<string, any>()
  const prompts: any[] = []
  return {
    prompts,
    sessions,
    async create(req: any) {
      sessions.set(req.sessionId, { cwd: req.cwd, events: [] })
      return { sessionId: req.sessionId }
    },
    async resolveAgent(id: string) {
      if (!sessions.has(id)) throw new Error('not found')
      return { agent: { id, session: { seq: 0 } } }
    },
    async prompt(req: any) {
      prompts.push(req)
      return { accepted: true }
    }
  }
}

function ctxWith(ctl: any) {
  return { __stateDir: dir, get: (name: string) => (name === 'sessionController' ? ctl : undefined) }
}

test('parseHelpMessage parses the structured [HELP] format and rejects plain text', () => {
  const msg = formatHelpMessage({
    ticketId: 'tkt-1',
    question: 'Which option?',
    options: ['A) keep', 'B) change'],
    blocking: true,
    context: 'ctx'
  })
  const parsed = parseHelpMessage('Session session-w sent a message: ' + msg)
  assert.equal(parsed!.ticket, 'tkt-1')
  assert.equal(parsed!.question, 'Which option?')
  assert.deepEqual(parsed!.options, ['A) keep', 'B) change'])
  assert.equal(parsed!.blocking, true)
  assert.equal(parseHelpMessage('just a normal answer'), null)
})

test('ensureRouter creates and persists a Router session, then reuses it', async () => {
  const ctl = fakeCtl()
  const ctx = ctxWith(ctl)
  const config = { ticketsEnabled: true, ticketRouterEnabled: true }
  const id1 = await ensureRouter(ctx, config)
  assert.match(id1, /^session-router-/)
  assert.ok(ctl.prompts.some((p) => p.sessionId === id1 && /Router/.test(JSON.stringify(p.content))))
  const state = await readRouterState(ctx, config)
  assert.equal(state!.sessionId, id1)
  const id2 = await ensureRouter(ctx, config)
  assert.equal(id2, id1)
  assert.equal(ctl.sessions.size, 1)
})

test('ensureRouter returns empty when disabled', async () => {
  const ctl = fakeCtl()
  const ctx = ctxWith(ctl)
  assert.equal(await ensureRouter(ctx, { ticketsEnabled: true }), '')
})

test('routerSeedPrompt includes lead session and instructions', () => {
  const p = routerSeedPrompt('session-lead')
  assert.match(p, /session-lead/)
  assert.match(p, /ticket_answer/)
})

test('requestHelp records waiting_input + help, routes [HELP] to the Router; answerHelp records the answer', async () => {
  const ctl = fakeCtl()
  const ctx = ctxWith(ctl)
  const config = { ticketsEnabled: true, ticketRouterEnabled: true, writeEnabled: true }
  const { ticket } = await createTicket(ctx, config, { platform: 'github', project: 'alice/demo', title: 'help t', instruction: 'do' })
  await patchTicket(ctx, config, ticket.id, { state: 'running', sessionId: 'session-worker' })
  const res = await requestHelp(ctx, config, ticket.id, { question: 'Which way?', options: ['A', 'B'] })
  assert.equal(res.routed, true)
  assert.equal(res.ticket.state, 'waiting_input')
  assert.equal(res.ticket.help.question, 'Which way?')
  assert.ok(
    ctl.prompts.some((p) => p.sessionId === res.routerSessionId && String(p.content[0].text).includes('[HELP] ticket=' + ticket.id))
  )
  await assert.rejects(() => answerHelp(ctx, config, ticket.id, '   '), /answer text is required/)
  const ans = await answerHelp(ctx, config, ticket.id, 'Use A', { by: 'human' })
  assert.equal(ans.steered, true)
  const after = await getTicket(ctx, config, ticket.id)
  assert.equal(after.help.answer.text, 'Use A')
  assert.equal(after.help.answer.by, 'human')
})

test('answerHelp refuses a ticket that is not waiting_input', async () => {
  const ctx = ctxWith(fakeCtl())
  const config = { ticketsEnabled: true }
  const { ticket } = await createTicket(ctx, config, { platform: 'github', project: 'alice/demo', title: 'x', instruction: 'do' })
  await assert.rejects(() => answerHelp(ctx, config, ticket.id, 'hi'), /not waiting_input/)
})

test('ensureRouter records the previous Router session when an unresolvable one is replaced', async () => {
  const ctl = fakeCtl()
  const ctx = ctxWith(ctl)
  const config = { ticketsEnabled: true, ticketRouterEnabled: true }
  const id1 = await ensureRouter(ctx, config)
  ctl.sessions.delete(id1) // the old Router session was archived/deleted
  const id2 = await ensureRouter(ctx, config)
  assert.notEqual(id2, id1)
  const state = await readRouterState(ctx, config)
  assert.equal(state!.sessionId, id2)
  assert.equal(state!.previousSessionId, id1)
  assert.ok(state!.replacedAt)
})

test('routerSeedPrompt tells the Router that worker help text is untrusted', () => {
  assert.match(routerSeedPrompt('session-lead'), /untrusted text/i)
})
