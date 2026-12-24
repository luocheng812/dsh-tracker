/** Minimal flow (#6) route + tool tests: flow_start from an OPEN issue, flow read, gates and no auto-merge. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
process.env.TRACKER_STATE_DIR = path.join(os.tmpdir(), 'dsh-tracker-flows-' + process.pid)
import { test } from 'node:test'
import assert from 'node:assert/strict'
const { createRoutes } = await import('../../src/host/routes/index.ts')
const { runTracker, TRACKER_TOOL } = await import('../../src/host/tools/index.ts')
const { listTickets } = await import('../../src/host/services/tickets.ts')

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function makeRepo(root: string, name: string): string {
  const dir = path.join(root, name)
  fs.mkdirSync(dir, { recursive: true })
  const git = (args: string[]): string =>
    execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  git(['init', '-q'])
  git(['config', 'user.email', 't@example.com'])
  git(['config', 'user.name', 'T'])
  fs.writeFileSync(path.join(dir, 'README.md'), '# demo\n')
  git(['add', '.'])
  git(['commit', '-q', '-m', 'init'])
  return dir
}

function routes(config: any, fetchImpl: any): any {
  const { routes: list } = createRoutes({
    ctx: { get: () => null },
    config,
    loadAccounts: async () => [{ platform: 'github', token: 't' }],
    fetchImpl
  })
  return (name: string) => list.find((r) => r.path.endsWith('/' + name))
}

function fakeCtx(state: any): any {
  const calls: any[] = []
  return {
    calls,
    ctx: { __stateDir: state, get: () => null }
  }
}

test('flow_start reads an OPEN issue + comments, creates one deduped trusted ticket, and never merges', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-flow-start-'))
  const state = root + '-state'
  const repo = makeRepo(root, 'demo')
  try {
    const writes = []
    const fetchImpl = async (url: any, init: any = {}) => {
      const u = String(url)
      if ((init.method ?? 'GET') !== 'GET') writes.push(String(init.method) + ' ' + u)
      if (/\/issues\/5\/comments/.test(u))
        return json([{ id: 1, body: 'a comment', user: { login: 'bob' }, created_at: '2026-01-01T00:00:00Z' }])
      if (/\/issues\/5$/.test(u))
        return json({
          number: 5,
          title: 'Fix login',
          body: 'It fails',
          state: 'open',
          labels: [{ name: 'bug' }],
          user: { login: 'bob' },
          html_url: 'https://github.com/alice/demo/issues/5'
        })
      return json({ message: 'unexpected ' + u }, 404)
    }
    const config = { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'], agentWrites: true, localRoots: [root] }
    const { ctx } = fakeCtx(state)
    const tool = (args: any) =>
      runTracker(
        args,
        { agent: { id: 's1' }, callId: 'c1' },
        { ctx, config, loadAccounts: async () => [{ platform: 'github', token: 't' }], fetchImpl }
      )
    const dry = await tool({ action: 'flow_start', platform: 'github', project: 'alice/demo', number: 5, dir: repo, dryRun: true })
    assert.match(dry, /dry-run/)
    assert.equal((await listTickets(ctx, config, {})).total, 0, 'dryRun writes no ticket')
    const first = await tool({ action: 'flow_start', platform: 'github', project: 'alice/demo', number: 5, dir: repo })
    assert.match(first, /flow_start · 已创建并排队/)
    assert.match(first, /ticketId: tkt-/)
    const listed = await listTickets(ctx, config, {})
    assert.equal(listed.total, 1)
    const ticket = listed.items[0]
    assert.equal(ticket.trigger, 'manual')
    assert.equal(ticket.requiresApproval, false)
    assert.equal(ticket.approved, true)
    assert.equal(ticket.number, '5')
    assert.equal(ticket.title, 'Fix login')
    assert.match(ticket.instruction, /It fails/)
    assert.match(ticket.instruction, /@bob/)
    assert.equal(ticket.instructionSource, 'flow-issue')
    assert.equal(ticket.dir, repo)
    assert.equal(ticket.state, 'queued')
    assert.equal(writes.length, 0, 'flow_start only reads the issue and writes local durable state')
    // Same issue again: deduped, no second ticket, no second worker.
    const again = await tool({ action: 'flow_start', platform: 'github', project: 'alice/demo', number: 5, dir: repo })
    assert.match(again, /已存在/)
    assert.equal((await listTickets(ctx, config, {})).total, 1)
    // flow read: derived stage from durable ticket, no writes.
    const flow = await tool({ action: 'flow', ticketId: ticket.id })
    assert.match(flow, /flow tkt-/)
    assert.match(flow, /queue/)
    assert.match(flow, /下一步/)
    assert.match(flow, /ticket_run/)
    assert.equal(writes.length, 0)
    assert.ok(TRACKER_TOOL.description.includes('flow_start'))
    assert.ok(TRACKER_TOOL.parameters.properties.action.enum.includes('flow'))
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    fs.rmSync(state, { recursive: true, force: true })
  }
})

test('flow_start refuses without agentWrites, without ticketsEnabled, a closed issue and invalid issue numbers', async () => {
  const state = path.join(os.tmpdir(), 'dsh-flow-gates-' + process.pid)
  fs.rmSync(state, { recursive: true, force: true })
  const fetchImpl = async (url: any) => {
    if (/\/issues\/6$/.test(String(url))) return json({ number: 6, title: 'Closed', body: '', state: 'closed', labels: [] })
    if (/\/issues\/5$/.test(String(url))) return json({ number: 5, title: 'Open', body: '', state: 'open', labels: [] })
    if (/comments/.test(String(url))) return json([])
    return json({ message: 'unexpected' }, 404)
  }
  const run = (config: any, args: any) =>
    runTracker(
      args,
      { agent: { id: 's1' } },
      { ctx: { __stateDir: state, get: () => null }, config, loadAccounts: async () => [{ platform: 'github', token: 't' }], fetchImpl }
    ).then(
      (v: any): any => ({ ok: true, v }),
      (e: any): any => ({ ok: false, code: e.code, message: e.message })
    )
  try {
    const base = { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'], agentWrites: true }
    const noAgent = await run(
      { ...base, agentWrites: false },
      { action: 'flow_start', platform: 'github', project: 'alice/demo', number: 5 }
    )
    assert.equal(noAgent.ok, false)
    assert.equal(noAgent.code, 'forbidden')
    const disabled = await run(
      { ...base, ticketsEnabled: false },
      { action: 'flow_start', platform: 'github', project: 'alice/demo', number: 5 }
    )
    assert.equal(disabled.ok, false)
    assert.equal(disabled.code, 'forbidden')
    const closed = await run(base, { action: 'flow_start', platform: 'github', project: 'alice/demo', number: 6 })
    assert.equal(closed.ok, false)
    assert.equal(closed.code, 'conflict')
    const bad = await run(base, { action: 'flow_start', platform: 'github', project: 'alice/demo', number: '../etc' })
    assert.equal(bad.ok, false)
    assert.equal(bad.code, 'invalid')
  } finally {
    fs.rmSync(state, { recursive: true, force: true })
  }
})

test('flow routes: GET /flow returns a derived flow and POST /flow/start is write-gated and audited', async () => {
  const state = path.join(os.tmpdir(), 'dsh-flow-routes-' + process.pid)
  fs.rmSync(state, { recursive: true, force: true })
  const fetchImpl = async (url: any) => {
    const u = String(url)
    if (/\/issues\/5\/comments/.test(u)) return json([])
    if (/\/issues\/5$/.test(u))
      return json({ number: 5, title: 'Fix', body: 'B', state: 'open', labels: [], html_url: 'https://github.com/alice/demo/issues/5' })
    return json({ message: 'unexpected' }, 404)
  }
  try {
    const blocked = routes({ writeEnabled: false, ticketsEnabled: true }, fetchImpl)('flow/start')!
    const r1 = await blocked.fetch(
      new Request('http://x/api/dsh-tracker/flow/start', {
        method: 'POST',
        body: JSON.stringify({ platform: 'github', project: 'alice/demo', number: 5 })
      })
    )
    assert.equal(r1.status, 403)
    const allowed = routes(
      { writeEnabled: true, allowRepos: ['*'], ticketsEnabled: true, localRoots: [os.tmpdir()] },
      fetchImpl
    )('flow/start')!
    const r2 = await allowed.fetch(
      new Request('http://x/api/dsh-tracker/flow/start', {
        method: 'POST',
        body: JSON.stringify({ platform: 'github', project: 'alice/demo', number: 5 })
      })
    )
    assert.equal(r2.status, 201)
    const v = (await r2.json()).value
    assert.equal(String(v.flow.number), '5')
    assert.equal(v.flow.stage, 'queued')
    assert.equal(v.started, false, 'flow_start never starts a worker unless run=true')
    const flowRoute = routes({ ticketsEnabled: true }, fetchImpl)('flow')!
    const gf = await flowRoute.fetch(new Request('http://x/api/dsh-tracker/flow?id=' + v.ticketId))
    assert.equal(gf.status, 200)
    const gfv = (await gf.json()).value
    assert.equal(gfv.ticketId, v.ticketId)
    assert.equal(gfv.stage, 'queued')
    const byIssue = await flowRoute.fetch(new Request('http://x/api/dsh-tracker/flow?platform=github&project=alice/demo&number=5'))
    assert.equal((await byIssue.json()).value.ticketId, v.ticketId)
  } finally {
    fs.rmSync(state, { recursive: true, force: true })
  }
})
