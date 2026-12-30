/** Running-worker steer: only live running ticket workers accept text; duplicates replay; nothing waits for a reply. */
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

process.env.TRACKER_STATE_DIR = path.join(os.tmpdir(), 'dsh-tracker-msg-' + process.pid)
const { sendTicketMessage } = await import('../../src/host/services/session-message.ts')
const { createTicket, getTicket, patchTicket } = await import('../../src/host/services/tickets.ts')
const { clearScanCache } = await import('../../src/host/services/localgit.ts')
clearScanCache()

function ctxWithController(controller: any): any {
  return {
    get(name: string) {
      return name === 'sessionController' ? controller : undefined
    }
  }
}

function runningTicket(ctx: any, config: any, id: string, sessionId = 'session-worker') {
  return patchTicket(ctx, config, id, { state: 'running', sessionId })
}

function mkTicket(ctx: any, config: any, id: string) {
  return createTicket(ctx, config, {
    platform: 'github',
    project: 'acme/demo',
    title: 'fix ' + id,
    trigger: 'manual',
    instruction: 'do it'
  })
}

test('steer sends text to a running worker and records messageId', async () => {
  const config = { ticketsEnabled: true, writeEnabled: true, agentWrites: true, allowRepos: ['*'] }
  const prompts: any[] = []
  const controller = {
    async resolveAgent(id: string) {
      return { agent: { id } }
    },
    async prompt(req: any) {
      prompts.push(req)
      return { accepted: true }
    }
  }
  const ctx = ctxWithController(controller)
  const made = await mkTicket(ctx, config, 't1')
  await runningTicket(ctx, config, made.ticket.id)
  const res = await sendTicketMessage(ctx, config, made.ticket.id, 'tests fail in foo; use bar')
  assert.equal(res.accepted, true)
  assert.equal(prompts.length, 1)
  assert.equal(prompts[0].sessionId, 'session-worker')
  assert.equal(prompts[0].mode, 'steer')
  assert.equal(prompts[0].content[0].text, 'tests fail in foo; use bar')
  const t = await getTicket(ctx, config, made.ticket.id)
  assert.equal(t.messages.length, 1)
  assert.equal(t.messages[0].messageId, res.messageId)
  assert.ok(t.history.some((h: any) => String(h.note).includes('steer accepted')))
})

test('non-running ticket is refused before touching the session controller', async () => {
  const config = { ticketsEnabled: true, writeEnabled: true, agentWrites: true }
  let called = 0
  const ctx = ctxWithController({
    async resolveAgent() {
      called++
      return { agent: {} }
    },
    async prompt() {
      called++
    }
  })
  const made = await mkTicket(ctx, config, 't2')
  await assert.rejects(() => sendTicketMessage(ctx, config, made.ticket.id, 'hello'), /not running/)
  assert.equal(called, 0)
})

test('running ticket without a worker session is refused', async () => {
  const config = { ticketsEnabled: true, writeEnabled: true, agentWrites: true }
  let called = 0
  const ctx = ctxWithController({
    async resolveAgent() {
      called++
      return { agent: {} }
    },
    async prompt() {
      called++
    }
  })
  const made = await mkTicket(ctx, config, 't3')
  await patchTicket(ctx, config, made.ticket.id, { state: 'running' })
  await assert.rejects(() => sendTicketMessage(ctx, config, made.ticket.id, 'hello'), /no worker session/)
  assert.equal(called, 0)
})

test('empty, whitespace and oversized messages are rejected', async () => {
  const config = { ticketsEnabled: true, writeEnabled: true, agentWrites: true }
  const ctx = ctxWithController({
    async resolveAgent() {
      return { agent: {} }
    },
    async prompt() {}
  })
  const made = await mkTicket(ctx, config, 't4')
  await runningTicket(ctx, config, made.ticket.id)
  await assert.rejects(() => sendTicketMessage(ctx, config, made.ticket.id, '   '), /non-empty/)
  await assert.rejects(() => sendTicketMessage(ctx, config, made.ticket.id, 'x'.repeat(9000)), /too long/)
})

test('duplicate requestId replays the prior accepted result without sending twice', async () => {
  const config = { ticketsEnabled: true, writeEnabled: true, agentWrites: true }
  let calls = 0
  const controller = {
    async resolveAgent(id: string) {
      return { agent: { id } }
    },
    async prompt() {
      calls++
      return { accepted: true }
    }
  }
  const ctx = ctxWithController(controller)
  const made = await mkTicket(ctx, config, 't5')
  await runningTicket(ctx, config, made.ticket.id)
  const first = await sendTicketMessage(ctx, config, made.ticket.id, 'first', { requestId: 'req-1' })
  const second = await sendTicketMessage(ctx, config, made.ticket.id, 'first', { requestId: 'req-1' })
  assert.equal(calls, 1)
  assert.equal(second.messageId, first.messageId)
  assert.equal(second.accepted, true)
})

test('missing sessionController yields a clear unavailable error', async () => {
  const config = { ticketsEnabled: true, writeEnabled: true, agentWrites: true }
  const ctx: any = {
    get() {
      return undefined
    }
  }
  const made = await mkTicket(ctx, config, 't6')
  await runningTicket(ctx, config, made.ticket.id)
  await assert.rejects(() => sendTicketMessage(ctx, config, made.ticket.id, 'hi'), /sessionController is unavailable/)
})

test('controller failure propagates as unavailable and records no message', async () => {
  const config = { ticketsEnabled: true, writeEnabled: true, agentWrites: true }
  const controller = {
    async resolveAgent(id: string) {
      return { agent: { id } }
    },
    async prompt() {
      throw new Error('boom')
    }
  }
  const ctx = ctxWithController(controller)
  const made = await mkTicket(ctx, config, 't7')
  await runningTicket(ctx, config, made.ticket.id)
  await assert.rejects(() => sendTicketMessage(ctx, config, made.ticket.id, 'hi'), /could not steer/)
  const t = await getTicket(ctx, config, made.ticket.id)
  assert.equal(t.messages, undefined)
})

test('ticket/message route steers a running worker and disables non-running tickets', async () => {
  const { createRoutes } = await import('../../src/host/routes/index.ts')
  const state = process.env.TRACKER_STATE_DIR + '-route-msg'
  const fsMod = await import('node:fs')
  fsMod.rmSync(state, { recursive: true, force: true })
  const prompts: any[] = []
  const controller = {
    async resolveAgent(id: string) {
      return { agent: { id } }
    },
    async prompt(req: any) {
      prompts.push(req)
      return { accepted: true }
    }
  }
  const ctx: any = {
    get(name: string) {
      return name === 'sessionController' ? controller : undefined
    },
    __stateDir: state
  }
  const config = { ticketsEnabled: true, writeEnabled: true, agentWrites: true, allowRepos: ['*'] }
  const { routes } = createRoutes({ ctx, config, loadAccounts: async () => [], fetchImpl: async () => new Response('{}') })
  const call = async (path: string, init: any = {}) => {
    const route = routes.find((r: any) => r.path.endsWith('/' + path))
    assert.ok(route, 'route ' + path)
    const res = await route.fetch(
      new Request('http://x/api/dsh-tracker/' + path, { headers: { 'content-type': 'application/json' }, ...init })
    )
    return { status: res.status, body: await res.json() }
  }
  const created = await call('ticket/create', {
    method: 'POST',
    body: JSON.stringify({ platform: 'github', project: 'acme/demo', title: 'msg route' })
  })
  const id = created.body.value.id
  // queued -> refused
  const early = await call('ticket/message', { method: 'POST', body: JSON.stringify({ id, message: 'too early' }) })
  assert.equal(early.status, 409)
  assert.equal(prompts.length, 0)
  await patchTicket(ctx, config, id, { state: 'running', sessionId: 'session-route' })
  const ok = await call('ticket/message', { method: 'POST', body: JSON.stringify({ id, message: 'steer now' }) })
  assert.equal(ok.status, 200)
  assert.equal(ok.body.value.accepted, true)
  assert.equal(prompts.length, 1)
  assert.equal(prompts[0].mode, 'steer')
  const empty = await call('ticket/message', { method: 'POST', body: JSON.stringify({ id, message: '   ' }) })
  assert.equal(empty.status, 400)
  assert.equal(empty.body.error.code, 'invalid')
})
