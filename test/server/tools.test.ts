/** tracker agent tool: schema, registration through ctx.inject(['tools']), action outputs. */
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
process.env.TRACKER_STATE_DIR = path.join(os.tmpdir(), 'dsh-tracker-tool-test-' + process.pid)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../../src/host/index.ts'
import { TRACKER_TOOL, createTrackerTool, runTracker, TOOL_NAME } from '../../src/host/tools/index.ts'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

const calls: { url: string; method: string }[] = []
const fetchImpl = (async (url: any, init: any = {}) => {
  calls.push({ url: String(url), method: init.method ?? 'GET' })
  const u = String(url)
  const method = init.method ?? 'GET'
  if (method === 'POST' && /\/repos\/alice\/demo\/issues$/.test(u))
    return json({ number: 42, title: 'New issue', state: 'open', html_url: 'https://github.com/alice/demo/issues/42' }, 201)
  if (method === 'POST' && /\/issues\/\d+\/comments$/.test(u))
    return json({ id: 900, html_url: 'https://github.com/alice/demo/issues/5#issuecomment-900', created_at: '2026-12-23T10:00:00Z' }, 201)
  if (method === 'POST' && /\/pulls\/\d+\/comments$/.test(u))
    return json({ id: 901, body: 'nit', path: 'a.js', line: 9, user: { login: 'alice' }, created_at: '2026-12-23T10:00:00Z' }, 201)
  if (method === 'POST' && /\/pulls\/\d+\/reviews$/.test(u))
    return json({ id: 902, state: 'APPROVED', html_url: 'https://github.com/alice/demo/pull/7#pullrequestreview-902' }, 200)
  if (method === 'PUT' && /\/pulls\/\d+\/merge$/.test(u)) return json({ merged: true, sha: 'abc', message: 'merged' }, 200)
  if (method === 'POST' && /\/milestones$/.test(u)) return json({ number: 8, title: 'v2', state: 'open' }, 201)
  if (method === 'PATCH' && /\/issues\/5$/.test(u)) return json({ number: 5, title: 'Updated', state: 'open', labels: [] }, 200)
  if (method === 'POST' && /\/pulls$/.test(u))
    return json({ number: 9, title: 'PR', state: 'open', head: { ref: 'fix', sha: 'abc' }, base: { ref: 'main' } }, 201)
  if (u.endsWith('/user')) return json({ login: 'alice', name: 'Alice' })
  if (u.includes('/user/repos'))
    return json([
      {
        id: 1,
        full_name: 'alice/demo',
        html_url: 'https://github.com/alice/demo',
        default_branch: 'main',
        private: false,
        description: 'demo repo'
      }
    ])
  if (u.includes('/issues/5/comments'))
    return json([{ id: 1, body: 'same problem', user: { login: 'carol' }, created_at: '2026-12-20T11:00:00Z' }])
  if (u.includes('/issues/7/comments')) return json([{ id: 2, body: 'LGTM', user: { login: 'carol' }, created_at: '2026-12-20T11:00:00Z' }])
  if (u.includes('/issues/5'))
    return json({
      number: 5,
      title: 'A bug',
      body: 'details',
      state: 'open',
      labels: [{ name: 'bug', color: 'f00' }],
      user: { login: 'bob' },
      updated_at: '2026-12-20T10:00:00Z',
      html_url: 'https://github.com/alice/demo/issues/5',
      comments: 1
    })
  if (u.includes('/issues'))
    return json([
      { number: 5, title: 'A bug', state: 'open', user: { login: 'bob' }, labels: [], html_url: 'https://github.com/alice/demo/issues/5' }
    ])
  if (u.includes('/commits/abc/check-runs'))
    return json({
      total_count: 1,
      check_runs: [{ id: 1, name: 'ci', status: 'completed', conclusion: 'success', details_url: 'https://ci.example/1' }]
    })
  if (u.includes('/commits/abc/status')) return json({ state: 'success', statuses: [] })
  if (u.includes('/pulls/7/comments'))
    return json([{ id: 3, body: 'nit on line', path: 'a.js', line: 9, user: { login: 'carol' }, created_at: '2026-12-20T12:00:00Z' }])
  if (u.includes('/pulls/7/reviews')) return json([])
  if (u.includes('/pulls/7'))
    return json({
      number: 7,
      title: 'Fix bug',
      body: 'patch',
      state: 'open',
      draft: false,
      head: { ref: 'fix', sha: 'abc' },
      base: { ref: 'main', sha: 'def' },
      user: { login: 'bob' },
      additions: 3,
      deletions: 1,
      changed_files: 2,
      html_url: 'https://github.com/alice/demo/pull/7'
    })
  if (u.includes('/pulls'))
    return json([
      {
        number: 7,
        title: 'Fix bug',
        state: 'open',
        draft: false,
        head: { ref: 'fix', sha: 'abc' },
        base: { ref: 'main', sha: 'def' },
        user: { login: 'bob' },
        html_url: 'https://github.com/alice/demo/pull/7'
      }
    ])
  if (u.includes('/milestones'))
    return json([
      { number: 3, title: 'v1', state: 'open', description: 'first', due_on: '2026-12-31T00:00:00Z', open_issues: 2, closed_issues: 1 }
    ])
  return json({ message: 'not found' }, 404)
}) as unknown as typeof fetch

function run(args: any) {
  calls.length = 0
  return runTracker(
    args,
    {},
    { ctx: { get: () => null }, config: {}, loadAccounts: async () => [{ platform: 'github', token: 't' }], fetchImpl }
  )
}

test('tool definition has a valid name, strict schema and renderer', () => {
  assert.equal(TRACKER_TOOL.name, TOOL_NAME)
  assert.equal(TRACKER_TOOL.parameters.type, 'object')
  assert.deepEqual(TRACKER_TOOL.parameters.required, ['action'])
  assert.equal(TRACKER_TOOL.parameters.additionalProperties, false)
  assert.ok(TRACKER_TOOL.parameters.properties.action.enum.includes('issues'))
  assert.equal(typeof TRACKER_TOOL.output.render, 'function')
  const rendered = TRACKER_TOOL.output.render({}, 'hello')
  assert.deepEqual(rendered, [{ type: 'text', text: 'hello' }])
  assert.ok(TRACKER_TOOL.timeoutMs > 0)
  // Intentional change: third platform gongfeng is part of the tool surface.
  assert.deepEqual(TRACKER_TOOL.parameters.properties.platform.enum, ['github', 'gitee', 'gongfeng'])
  assert.match(TRACKER_TOOL.description, /Tencent Gongfeng/)
  assert.match(TRACKER_TOOL.description, /Gongfeng/)
})

test('status reports connected accounts and read-only policy', async () => {
  const out = await run({ action: 'status' })
  assert.match(out, /github: 已连接 @alice/)
  assert.match(out, /写操作: 关闭（只读）/)
})

test('status with writes on reports writable policy and allowRepos', async () => {
  const out = await runTracker(
    { action: 'status' },
    {},
    {
      ctx: { get: () => null },
      config: { writeEnabled: true, allowRepos: ['*'], dryRun: false },
      loadAccounts: async () => [{ platform: 'github', token: 't' }],
      fetchImpl
    }
  )
  assert.match(out, /写操作: 已开启/)
  assert.match(out, /allowRepos: \*/)
  assert.match(out, /DSH 设置/)
})

test('projects lists visible repositories and filters by platform', async () => {
  const out = await run({ action: 'projects' })
  assert.match(out, /alice\/demo/)
  assert.match(out, /demo repo/)
  const out2 = await run({ action: 'projects', platform: 'gitee' })
  assert.match(out2, /(unsupported|未配置|not configured)/i)
})

test('issues lists issues and never makes a write request', async () => {
  const out = await run({ action: 'issues', platform: 'github', project: 'alice/demo' })
  assert.match(out, /#5 \[open\] A bug/)
  assert.match(out, /https:\/\/github.com\/alice\/demo\/issues\/5/)
  assert.ok(calls.every((c) => c.method === 'GET'))
})

test('issue reads one issue with its comments', async () => {
  const out = await run({ action: 'issue', platform: 'github', project: 'alice/demo', number: 5 })
  assert.match(out, /#5 · A bug/)
  assert.match(out, /details/)
  assert.match(out, /@carol/)
  assert.match(out, /same problem/)
  assert.ok(calls.every((c) => c.method === 'GET'))
})

test('pulls and pull report branch, state and stats', async () => {
  const list = await run({ action: 'pulls', platform: 'github', project: 'alice/demo' })
  assert.match(list, /#7 \[open\] Fix bug · fix → main/)
  const one = await run({ action: 'pull', platform: 'github', project: 'alice/demo', number: 7 })
  assert.match(one, /\+3 -1 \(2 files\)/)
  assert.match(one, /LGTM/)
})

test('milestones lists milestones with progress', async () => {
  const out = await run({ action: 'milestones', platform: 'github', project: 'alice/demo' })
  assert.match(out, /#3 \[open\] v1/)
  assert.match(out, /1\/3 closed/)
})

test('invalid arguments return friendly errors instead of throwing', async () => {
  const tool = createTrackerTool({ get: () => null }, {})
  const out = await tool.execute({ action: 'nope' }, {})
  assert.match(out, /错误 \(invalid\)/)
  const out2 = await tool.execute({ action: 'issues' }, {})
  assert.match(out2, /错误 \(invalid\)/)
  const out3 = await tool.execute({ action: 'issues', platform: 'github', project: '../evil' }, {})
  assert.match(out3, /错误 \(invalid\)/)
})

test('apply registers the tool when tools service is present and unwinds on dispose', async () => {
  const registered: any[] = []
  const effects: { label: any; dispose: any }[] = []
  const injected: any[] = []
  const connection = { fetch: { register: () => () => {} } }
  const ctx: any = {
    get(name: any) {
      return name === 'connection' ? connection : null
    },
    effect(fn: any, label: any) {
      effects.push({ label, dispose: fn() })
      return effects.at(-1)!.dispose
    },
    inject(names: any, cb: any) {
      injected.push(names)
      cb({
        tools: {
          register: (tool: any) => {
            registered.push(tool)
            return () => {
              registered.length = 0
            }
          }
        },
        effect(fn: any, label: any) {
          const dispose = fn()
          effects.push({ label, dispose })
          return dispose
        }
      })
    }
  }
  apply(ctx, {})
  assert.deepEqual(injected, [['tools'], ['skills']])
  assert.equal(registered.length, 1)
  assert.equal(registered[0].name, 'tracker')
  assert.ok(effects.some((e) => e.label === 'dsh-tracker: tool'))
})

test('apply still installs routes when ctx.inject is absent', () => {
  const routes: any[] = []
  const ctx = {
    get: (name: any) =>
      name === 'connection'
        ? {
            fetch: {
              register: (r: any) => {
                routes.push(r)
                return () => {}
              }
            }
          }
        : null,
    effect: (fn: any) => fn()
  }
  apply(ctx, {})
  assert.equal(routes.length, 61)
})

test('pull_checks and pull_review_comments expose CI and inline comments read-only', async () => {
  const checks = await run({ action: 'pull_checks', platform: 'github', project: 'alice/demo', number: 7 })
  assert.match(checks, /CI checks/)
  assert.match(checks, /\[success\] ci/)
  assert.match(checks, /https:\/\/ci.example\/1/)
  const rcs = await run({ action: 'pull_review_comments', platform: 'github', project: 'alice/demo', number: 7 })
  assert.match(rcs, /nit on line/)
  assert.match(rcs, /a\.js:9/)
  assert.ok(calls.every((c) => c.method === 'GET'))
})

test('apply registers a runtime tracker skill when the skills service is present', async () => {
  const { registerTrackerSkill, SKILL_NAME } = await import('../../src/host/services/skill.ts')
  const registered: any[] = []
  const connection = { fetch: { register: () => () => {} } }
  const ctx = {
    get: (name: any) => (name === 'connection' ? connection : null),
    effect: (fn: any) => fn(),
    inject(names: any, cb: any) {
      if (names[0] === 'skills')
        cb({
          skills: {
            register: (skill: any) => {
              registered.push(skill)
              return () => {}
            }
          },
          effect: (fn: any) => fn()
        })
    }
  }
  apply(ctx, {})
  assert.equal(registered.length, 1)
  assert.equal(registered[0].name, SKILL_NAME)
  assert.equal(registered[0].name, 'tracker')
  assert.equal(registered[0].provider, 'dsh-tracker')
  assert.match(registered[0].content, /pull_checks/)
  assert.match(registered[0].content, /cordis\.patch\.yml/)
  assert.equal(typeof registerTrackerSkill, 'function')
})

async function writeRun(args: any, config: any, exec: any = { agent: { id: 'session-test' }, callId: 'call-1' }) {
  calls.length = 0
  try {
    return await runTracker(args, exec, {
      ctx: { get: () => null },
      config,
      loadAccounts: async () => [{ platform: 'github', token: 't' }],
      fetchImpl
    })
  } catch (error: any) {
    return `错误 (${error?.code ?? 'unavailable'}): ${String(error?.message ?? error)}`
  }
}

const WRITE_ON = { writeEnabled: true, agentWrites: true, allowRepos: ['*'] }

test('write actions are blocked by default with a clear agentWrites error and no upstream writes', async () => {
  const out = await writeRun(
    { action: 'issue_comment', platform: 'github', project: 'alice/demo', number: '5', body: 'hi' },
    { writeEnabled: true, allowRepos: ['*'] }
  )
  assert.match(out, /agent writes are disabled/)
  assert.match(out, /agentWrites/)
  assert.equal(calls.length, 0)
})

test('write actions are blocked when writeEnabled is false even with agentWrites on', async () => {
  const out = await writeRun(
    { action: 'issue_comment', platform: 'github', project: 'alice/demo', number: '5', body: 'hi' },
    { writeEnabled: false, agentWrites: true }
  )
  assert.match(out, /错误 \(forbidden\)/)
  assert.match(out, /writes are disabled/)
  assert.ok(calls.every((c) => c.method === 'GET'))
})

test('write actions respect allowRepos', async () => {
  const out = await writeRun(
    { action: 'issue_comment', platform: 'github', project: 'alice/other', number: '5', body: 'hi' },
    { ...WRITE_ON, allowRepos: ['alice/demo'] }
  )
  assert.match(out, /not in allowRepos/)
  assert.equal(calls.length, 0)
})

test('dryRun returns the shared route plan, writes nothing and audits dry_run', async () => {
  const out = await writeRun(
    { action: 'issue_create', platform: 'github', project: 'alice/demo', title: 'Dry run', dryRun: true },
    WRITE_ON
  )
  assert.match(out, /dry-run · issue_create/)
  assert.match(out, /未向平台发送任何写请求/)
  assert.match(out, /"action": "issue.create"/)
  assert.equal(calls.length, 0)
})

test('issue_comment executes through the shared route, audits the agent identity and reads back a result', async () => {
  const out = await writeRun(
    { action: 'issue_comment', platform: 'github', project: 'alice/demo', number: '5', body: 'looks good' },
    WRITE_ON,
    {
      agent: { id: 'session-abc' },
      callId: 'call-77'
    }
  )
  assert.match(out, /issue_comment · 已执行/)
  assert.match(out, /issuecomment-900/)
  assert.equal(calls.filter((c) => c.method === 'POST').length, 1)
  assert.match(calls.find((c) => c.method === 'POST')!.url, /\/repos\/alice\/demo\/issues\/5\/comments$/)
  const { readAudit } = await import('../../src/host/services/governance.ts')
  const audit = await readAudit(null, {}, { limit: 50 })
  const entry = audit.entries.filter((e) => e.action === 'issue.comment').at(-1)
  assert.equal(entry.outcome, 'ok')
  assert.equal(entry.via, 'agent')
  assert.equal(entry.agent, 'session-abc')
  assert.equal(entry.callId, 'call-77')
})

test('same idempotencyKey replays an agent write without a second POST', async () => {
  const key = 'tool-idem-' + Date.now()
  const args = { action: 'issue_create', platform: 'github', project: 'alice/demo', title: 'Once', idempotencyKey: key }
  const first = await writeRun(args, WRITE_ON)
  const postsAfterFirst = calls.filter((c) => c.method === 'POST').length
  const second = await writeRun(args, WRITE_ON)
  const postsAfterSecond = calls.filter((c) => c.method === 'POST').length
  assert.match(first, /已执行/)
  assert.match(second, /已重放/)
  assert.equal(postsAfterFirst, 1)
  assert.equal(postsAfterSecond, 0, 'replay must not issue another POST')
})

test('pull_review, pull_merge and milestone_create map tool args to the route payloads', async () => {
  const review = await writeRun(
    { action: 'pull_review', platform: 'github', project: 'alice/demo', number: '7', verdict: 'approve', body: 'LGTM' },
    WRITE_ON
  )
  assert.match(review, /pull_review · 已执行/)
  assert.equal(calls.filter((c) => c.method === 'POST').length, 1)
  const merge = await writeRun(
    { action: 'pull_merge', platform: 'github', project: 'alice/demo', number: '7', expectedHeadSha: 'abc', method: 'squash' },
    WRITE_ON
  )
  assert.match(merge, /pull_merge · 已执行/)
  assert.ok(calls.some((c) => c.method === 'PUT'))
  const ms = await writeRun({ action: 'milestone_create', platform: 'github', project: 'alice/demo', title: 'v2' }, WRITE_ON)
  assert.match(ms, /milestone_create · 已执行/)
})

test('write action argument errors come back as friendly invalid errors, not thrown', async () => {
  const out = await writeRun({ action: 'issue_comment', platform: 'github', project: 'alice/demo', number: '5' }, WRITE_ON)
  assert.match(out, /错误 \(invalid\)/)
  const out2 = await writeRun({ action: 'pull_merge', platform: 'github', project: 'alice/demo', number: '7' }, WRITE_ON)
  assert.match(out2, /expectedHeadSha/)
})

test('status reports agentWrites on/off separately from writeEnabled', async () => {
  const off = await writeRun({ action: 'status' }, { writeEnabled: true, allowRepos: ['*'] })
  assert.match(off, /Agent 写操作（agentWrites）: 关闭/)
  const on = await writeRun({ action: 'status' }, WRITE_ON)
  assert.match(on, /Agent 写操作（agentWrites）: 已开启/)
})

test('ticket actions are gated by ticketsEnabled and ticket_create/list work with the tool', async () => {
  const state = process.env.TRACKER_STATE_DIR + '-tool-tickets'
  const fs = await import('node:fs')
  fs.rmSync(state, { recursive: true, force: true })
  const ctx: any = { get: () => null, __stateDir: state }
  const base = { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'], agentWrites: true }
  const out = await runTracker({ action: 'tickets' }, {}, { ctx, config: base, loadAccounts: async () => [], fetchImpl })
  assert.match(out, /工单队列/)
  assert.match(out, /工单引擎: 已开启/)
  assert.match(out, /\(空\)/)
  const created = await runTracker(
    { action: 'ticket_create', platform: 'github', project: 'alice/demo', title: 'Tool ticket', body: 'do it' },
    {},
    { ctx, config: base, loadAccounts: async () => [], fetchImpl }
  )
  assert.match(created, /ticket_create · 已创建/)
  const id = /ticketId: (tkt-[^\s]+)/.exec(created)![1]
  const read = await runTracker({ action: 'ticket', ticketId: id }, {}, { ctx, config: base, loadAccounts: async () => [], fetchImpl })
  assert.match(read, /# 工单 tkt-/)
  assert.match(read, /Tool ticket/)
  const listed = await runTracker({ action: 'tickets' }, {}, { ctx, config: base, loadAccounts: async () => [], fetchImpl })
  assert.match(listed, new RegExp(id))
  // default off: forbidden
  let off = ''
  try {
    off = await runTracker(
      { action: 'ticket_create', platform: 'github', project: 'alice/demo', title: 'x' },
      {},
      { ctx, config: {}, loadAccounts: async () => [], fetchImpl }
    )
  } catch (error: any) {
    off = '错误 (' + error.code + '): ' + error.message
  }
  assert.match(off, /错误 \(forbidden\): ticket engine is disabled/)
})

test('ticket_create with run=true queues a background worker and ticket shows the outcome', async () => {
  const state = process.env.TRACKER_STATE_DIR + '-tool-ticket-run'
  const fs = await import('node:fs')
  fs.rmSync(state, { recursive: true, force: true })
  const ctx: any = { get: () => null, __stateDir: state }
  // No sessionController ⇒ running the ticket should fail with a clear message, not hang.
  const created = await runTracker(
    { action: 'ticket_create', platform: 'github', project: 'no/repo-here', title: 'Will fail', run: true },
    {},
    {
      ctx,
      config: { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'], agentWrites: true, localRoots: [process.env.TEMP || '.'] },
      loadAccounts: async () => [],
      fetchImpl
    }
  )
  assert.match(created, /ticket_create · 已创建/)
  const id = /ticketId: (tkt-[^\s]+)/.exec(created)![1]
  // wait for background run to settle
  let ticket = null
  // The background runner first calls resolveTicketRepo → scanRepos, which can take several
  // seconds on a busy machine. Wait for the ticket to settle instead of assuming a fixed delay.
  for (let i = 0; i < 400; i++) {
    await new Promise((r) => setTimeout(r, 100))
    ticket = JSON.parse(fs.readFileSync(state + '/tickets.json', 'utf8')).tickets.find((t: any) => t.id === id)
    if (ticket && (ticket.state === 'failed' || ticket.state === 'done')) break
  }
  assert.equal(ticket.state, 'failed')
  assert.match(ticket.error, /no local checkout/)
})

test('read tool actions reject path-like number values before any upstream call', async () => {
  for (const action of ['issue', 'pull', 'pull_checks', 'pull_review_comments']) {
    calls.length = 0
    await assert.rejects(
      () =>
        runTracker(
          { action, platform: 'github', project: 'alice/demo', number: '5/../../../../repos/victim/repo/issues/1' },
          {},
          { ctx: { get: () => null }, config: {}, loadAccounts: async () => [{ platform: 'github', token: 't' }], fetchImpl }
        ),
      (error: any) => error.code === 'invalid'
    )
    assert.equal(calls.length, 0, action + ' must not call upstream with a path-like number')
  }
  // Plain ids (GitHub numeric, Gitee alphanumeric) still work.
  calls.length = 0
  const out = await run({ action: 'issue', platform: 'github', project: 'alice/demo', number: '5' })
  assert.match(out, /A bug/)
})

test('tool ticket_create with dryRun returns a plan and leaves the queue empty', async () => {
  const state = process.env.TRACKER_STATE_DIR + '-tool-ticket-dryrun'
  const fs = await import('node:fs')
  fs.rmSync(state, { recursive: true, force: true })
  const ctx: any = { get: () => null, __stateDir: state }
  const out = await runTracker(
    { action: 'ticket_create', platform: 'github', project: 'alice/demo', title: 'Plan only', run: true, dryRun: true },
    {},
    {
      ctx,
      config: { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'], agentWrites: true },
      loadAccounts: async () => [],
      fetchImpl
    }
  )
  assert.match(out, /dry-run（未写入队列，未启动 worker）/)
  assert.equal(fs.existsSync(state + '/tickets.json'), false, 'a tool dry-run must not write the queue')
})

test('ticket tool writes need agentWrites + the shared write gate; ticket_cancel stays available', async () => {
  const state = process.env.TRACKER_STATE_DIR + '-tool-ticket-gate'
  const fsm = await import('node:fs')
  fsm.rmSync(state, { recursive: true, force: true })
  const ctx: any = { get: () => null, __stateDir: state }
  const invoke = (args: any, config: any) => runTracker(args, {}, { ctx, config, loadAccounts: async () => [], fetchImpl })
  const enabled = { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'], agentWrites: true }
  // agentWrites=false: list is fine, every ticket write is refused before touching the queue.
  const read = await invoke({ action: 'tickets' }, { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'] })
  assert.match(read, /工单队列/)
  await assert.rejects(
    () =>
      invoke(
        { action: 'ticket_create', platform: 'github', project: 'alice/demo', title: 'x' },
        { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'] }
      ),
    (error: any) => error.code === 'forbidden' && /agent writes are disabled/.test(error.message)
  )
  assert.equal(fsm.existsSync(state + '/tickets.json'), false, 'refused ticket_create must not write the queue')
  // allowRepos excludes the target
  await assert.rejects(
    () =>
      invoke({ action: 'ticket_create', platform: 'github', project: 'alice/demo', title: 'x' }, { ...enabled, allowRepos: ['bob/other'] }),
    (error: any) => error.code === 'forbidden' && /not in allowRepos/.test(error.message)
  )
  // create a real queued ticket for the rest of the assertions
  const created = await invoke(
    { action: 'ticket_create', platform: 'github', project: 'alice/demo', title: 'Gated ticket', body: 'x' },
    enabled
  )
  const id = /ticketId: (tkt-[^\s]+)/.exec(created)![1]
  // ticket_run / ticket_retry / ticket_poll need agentWrites and allowRepos
  await assert.rejects(
    () => invoke({ action: 'ticket_run', ticketId: id }, { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'] }),
    /agent writes are disabled/
  )
  await assert.rejects(() => invoke({ action: 'ticket_run', ticketId: id }, { ...enabled, allowRepos: ['bob/other'] }), /not in allowRepos/)
  await assert.rejects(
    () =>
      invoke(
        { action: 'ticket_poll', platform: 'github', project: 'alice/demo' },
        { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'] }
      ),
    /agent writes are disabled/
  )
  const current = await invoke({ action: 'ticket', ticketId: id }, enabled)
  assert.match(current, /状态: queued/)
  // dryRun previews without starting the worker or changing state
  const preview = await invoke({ action: 'ticket_run', ticketId: id, dryRun: true }, enabled)
  assert.match(preview, /dry-run/)
  assert.match(await invoke({ action: 'ticket', ticketId: id }, enabled), /状态: queued/)
  // ticket_cancel is a safety action: allowed even with agentWrites off, and dryRun previews only.
  const cancelPreview = await invoke(
    { action: 'ticket_cancel', ticketId: id, dryRun: true },
    { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'] }
  )
  assert.match(cancelPreview, /dry-run/)
  assert.match(await invoke({ action: 'ticket', ticketId: id }, enabled), /状态: queued/)
  const cancelled = await invoke({ action: 'ticket_cancel', ticketId: id }, { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'] })
  assert.match(cancelled, /state: cancelled/)
})

test('ticket_create rejects a dir outside localRoots through the tool', async () => {
  const state = process.env.TRACKER_STATE_DIR + '-tool-ticket-dir'
  const fsm = await import('node:fs')
  fsm.rmSync(state, { recursive: true, force: true })
  const ctx: any = { get: () => null, __stateDir: state }
  const config = { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'], agentWrites: true, localRoots: [process.env.TEMP || '.'] }
  await assert.rejects(
    () =>
      runTracker(
        { action: 'ticket_create', platform: 'github', project: 'alice/demo', title: 'Escape', dir: 'C:/Windows' },
        {},
        { ctx, config, loadAccounts: async () => [], fetchImpl }
      ),
    (error: any) => error.code === 'forbidden' && /localRoots/.test(error.message)
  )
  assert.equal(fsm.existsSync(state + '/tickets.json'), false)
})

test('pull_reviews lists submitted reviews read-only; pull_readiness returns an advisory summary and never writes', async () => {
  const reviews = await run({ action: 'pull_reviews', platform: 'github', project: 'alice/demo', number: 7 })
  assert.match(reviews, /reviews/)
  assert.ok(
    calls.every((c) => c.method === 'GET'),
    'pull_reviews is read-only'
  )
  const ready = await run({ action: 'pull_readiness', platform: 'github', project: 'alice/demo', number: 7 })
  assert.match(ready, /merge readiness/)
  assert.match(ready, /暂无已知阻塞/)
  assert.match(ready, /mergeable: 未知/)
  assert.match(ready, /requiredKnown=false/)
  assert.match(ready, /required-checks-unknown/)
  assert.ok(
    calls.every((c) => c.method === 'GET'),
    'pull_readiness is read-only'
  )
  assert.ok(TRACKER_TOOL.parameters.properties.action.enum.includes('pull_readiness'))
  assert.ok(TRACKER_TOOL.parameters.properties.action.enum.includes('pull_reviews'))
})

test('pull_readiness surfaces blockers for draft / pending checks / unresolved comments instead of saying ready', async () => {
  const fetchImpl2 = async (url: any) => {
    const u = String(url)
    if (u.endsWith('/graphql'))
      return json({
        data: { repository: { pullRequest: { reviewDecision: 'CHANGES_REQUESTED', mergeable: false, mergeStateStatus: 'BLOCKED' } } }
      })
    if (u.includes('/commits/abc/check-runs')) return json({ check_runs: [{ name: 'ci', status: 'completed', conclusion: 'success' }] })
    if (u.includes('/commits/abc/status')) return json({ state: 'success', statuses: [] })
    if (u.includes('/branches/main/protection'))
      return json({ required_status_checks: { contexts: ['ci'], checks: [{ context: 'lint' }] } })
    if (u.includes('/pulls/7/reviews'))
      return json([{ id: 'r1', state: 'CHANGES_REQUESTED', user: { login: 'bob' }, body: 'please change' }])
    if (u.includes('/pulls/7/comments')) return json([])
    if (u.includes('/pulls/7'))
      return json({
        number: 7,
        node_id: 'PR_7',
        state: 'open',
        draft: true,
        mergeable: true,
        head: { ref: 'fix', sha: 'abc' },
        base: { ref: 'main', sha: 'b' }
      })
    return json({})
  }
  const out = await runTracker(
    { action: 'pull_readiness', platform: 'github', project: 'alice/demo', number: 7 },
    {},
    { ctx: { get: () => null }, config: {}, loadAccounts: async () => [{ platform: 'github', token: 't' }], fetchImpl: fetchImpl2 }
  )
  assert.match(out, /就绪: 否/)
  assert.match(out, /draft/)
  assert.match(out, /checks-required-missing/)
  assert.match(out, /review-changes-requested/)
})

test('inbox is a read-only tool action: returns grouped buckets, never writes or asks for a project', async () => {
  assert.ok(TRACKER_TOOL.parameters.properties.action.enum.includes('inbox'))
  const calls2: any[] = []
  const fetchInbox = async (url: any, init: any = {}) => {
    calls2.push({ url: String(url), method: init.method ?? 'GET' })
    const u = String(url)
    if (u.includes('/search/issues')) {
      const q = new URL(u).searchParams.get('q') ?? ''
      if (q.includes('assignee:@me'))
        return json({
          total_count: 1,
          items: [
            {
              number: 5,
              title: 'assigned issue',
              state: 'open',
              repository_url: 'https://api.github.com/repos/alice/demo',
              html_url: 'https://github.com/alice/demo/issues/5'
            }
          ]
        })
      if (q.includes('review-requested:@me'))
        return json({
          total_count: 1,
          items: [
            {
              number: 7,
              title: 'review me',
              state: 'open',
              draft: true,
              repository_url: 'https://api.github.com/repos/alice/demo',
              html_url: 'https://github.com/alice/demo/pull/7',
              pull_request: {}
            }
          ]
        })
      return json({ total_count: 0, items: [] })
    }
    return json({})
  }
  const out = await runTracker(
    { action: 'inbox' },
    {},
    { ctx: { get: () => null }, config: {}, loadAccounts: async () => [{ platform: 'github', token: 't' }], fetchImpl: fetchInbox }
  )
  assert.match(out, /待我处理/)
  assert.match(out, /指给我 \(1\)/)
  assert.match(out, /请我评审 \(1\)/)
  assert.match(out, /CI 失败 \(0\)/)
  assert.match(out, /alice\/demo #5 \[open\] assigned issue/)
  assert.match(out, /alice\/demo !7 \[open \[draft\]\] review me/)
  assert.equal(calls2.length, 3)
  assert.ok(calls2.every((c) => c.method === 'GET'))
})

test('inbox tool stays available with writeEnabled=false and when no project argument is given', async () => {
  const out = await runTracker(
    { action: 'inbox' },
    {},
    {
      ctx: { get: () => null },
      config: { writeEnabled: false, agentWrites: false },
      loadAccounts: async () => [{ platform: 'github', token: 't' }],
      fetchImpl
    }
  )
  assert.match(out, /指给我 0/)
})

test('changes and changes_mark: local-only cursor digest, firstRun until marked, no write to the platform', async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-changes-tool-'))
  const cfg = { stateDir: baseDir }
  const calls2: any[] = []
  const fetchChanges = async (url: any, init: any = {}) => {
    calls2.push({ url: String(url), method: init.method ?? 'GET' })
    const q = new URL(String(url)).searchParams.get('q') ?? ''
    if (q.includes('assignee:@me'))
      return json({
        total_count: 1,
        items: [
          {
            number: 5,
            title: 'new issue',
            state: 'open',
            repository_url: 'https://api.github.com/repos/alice/demo',
            html_url: 'https://github.com/alice/demo/issues/5',
            updated_at: '2026-12-24T12:00:00Z'
          }
        ]
      })
    return json({ total_count: 0, items: [] })
  }
  const deps = {
    ctx: { get: () => null },
    config: cfg,
    loadAccounts: async () => [{ platform: 'github', token: 't' }],
    fetchImpl: fetchChanges
  }
  try {
    assert.ok(TRACKER_TOOL.parameters.properties.action.enum.includes('changes'))
    assert.ok(TRACKER_TOOL.parameters.properties.action.enum.includes('changes_mark'))
    const first = await runTracker({ action: 'changes' }, {}, deps)
    assert.match(first, /上次查看以来的变化/)
    assert.match(first, /还没有基线/)
    assert.equal(calls2.length, 0, 'firstRun must not call upstream')
    const marked = await runTracker({ action: 'changes_mark', platform: 'github' }, {}, deps)
    assert.match(marked, /lastSeen/)
    assert.ok(fs.existsSync(path.join(baseDir, 'lastSeen.json')))
    assert.ok(calls2.every((c) => c.method === 'GET'))
    // Backdate the cursor so the mock item is newer.
    const file = path.join(baseDir, 'lastSeen.json')
    const store = JSON.parse(fs.readFileSync(file, 'utf8'))
    store.platforms.github = '2026-12-24T00:00:00Z'
    fs.writeFileSync(file, JSON.stringify(store))
    const after = await runTracker({ action: 'changes' }, {}, deps)
    assert.match(after, /自 2026-12-24 00:00 以来/)
    assert.match(after, /alice\/demo #5 \[open\] new issue/)
    assert.equal(calls2.length, 3)
    assert.ok(calls2.every((c) => c.method === 'GET'))
  } finally {
    fs.rmSync(baseDir, { recursive: true, force: true })
  }
})

test('changes reports Gitee as unsupported and works without a project argument', async () => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-changes-tool-'))
  try {
    fs.writeFileSync(path.join(baseDir, 'lastSeen.json'), JSON.stringify({ v: 1, platforms: { github: '2026-12-24T00:00:00Z' } }))
    const calls2: any[] = []
    const fetchChanges = async (url: any) => {
      calls2.push(String(url))
      return json({ total_count: 0, items: [] })
    }
    const out = await runTracker(
      { action: 'changes' },
      {},
      {
        ctx: { get: () => null },
        config: { stateDir: baseDir },
        loadAccounts: async () => [
          { platform: 'github', token: 't' },
          { platform: 'gitee', token: 'g' }
        ],
        fetchImpl: fetchChanges
      }
    )
    assert.match(out, /上次查看以来的变化/)
    assert.match(out, /gitee/)
    assert.match(out, /unsupported/)
    assert.ok(calls2.some((u) => u.includes('/search/issues')))
  } finally {
    fs.rmSync(baseDir, { recursive: true, force: true })
  }
})

test('milestone_progress is a read-only tool action returning a cross-repo progress summary', async () => {
  assert.ok(TRACKER_TOOL.parameters.properties.action.enum.includes('milestone_progress'))
  const out = await run({ action: 'milestone_progress' })
  assert.match(out, /里程碑进度汇总/)
  assert.match(out, /alice\/demo #3 \[open\] v1/)
  assert.match(out, /1\/3 · 33%/)
  assert.ok(
    calls.every((c) => c.method === 'GET'),
    'milestone progress only reads'
  )
  const openOnly = await run({ action: 'milestone_progress', state: 'open' })
  assert.match(openOnly, /里程碑进度汇总/)
  await assert.rejects(() => run({ action: 'milestone_progress', state: 'bogus' }), /state must be/)
})

test('milestone_progress stays available with writes disabled', async () => {
  const out = await runTracker(
    { action: 'milestone_progress' },
    {},
    {
      ctx: { get: () => null },
      config: { writeEnabled: false, agentWrites: false },
      loadAccounts: async () => [{ platform: 'github', token: 't' }],
      fetchImpl
    }
  )
  assert.match(out, /里程碑进度汇总/)
})

test('digest is a read-only tool action returning the weekly Markdown digest', async () => {
  assert.ok(TRACKER_TOOL.parameters.properties.action.enum.includes('digest'))
  const out = await run({ action: 'digest', days: 7 })
  assert.match(out, /周报 \/ 站会摘要/)
  assert.match(out, /已合并 PR/)
  assert.match(out, /已关闭 issue/)
  assert.match(out, /新建 PR/)
  assert.match(out, /新建 issue/)
  assert.ok(calls.some((c) => c.url.includes('/search/issues')))
  assert.ok(
    calls.every((c) => c.method === 'GET'),
    'digest only reads'
  )
})

test('gongfeng is a first-class platform in tool schema and changes/changes_mark validation', async () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-gf-tool-'))
  try {
    const deps = {
      ctx: { get: () => null },
      config: { stateDir: repo, writeEnabled: false },
      loadAccounts: async () => [
        { platform: 'github', token: 't' },
        { platform: 'gongfeng', token: 'gf' }
      ],
      fetchImpl: async () => json({ total_count: 0, items: [] })
    }
    // changes_mark accepts gongfeng (default remains github).
    const marked = await runTracker({ action: 'changes_mark', platform: 'gongfeng' }, {}, deps)
    assert.match(marked, /lastSeen/)
    assert.match(marked, /gongfeng/)
    const store = JSON.parse(fs.readFileSync(path.join(repo, 'lastSeen.json'), 'utf8'))
    assert.ok(typeof store.platforms.gongfeng === 'string' && store.platforms.gongfeng.length > 0)
    assert.equal(store.platforms.github, undefined, 'marking gongfeng must not mark github')
    // Default remains github when platform is omitted.
    const def = await runTracker({ action: 'changes_mark' }, {}, deps)
    assert.match(def, /lastSeen/)
    assert.match(def, /github/)
    const store2 = JSON.parse(fs.readFileSync(path.join(repo, 'lastSeen.json'), 'utf8'))
    assert.ok(typeof store2.platforms.github === 'string' && store2.platforms.github.length > 0)
    // Unknown platform is still rejected.
    await assert.rejects(() => runTracker({ action: 'changes_mark', platform: 'bitbucket' }, {}, deps), /platform must be one of/)
    // changes accepts gongfeng without invalid-platform error.
    const changes = await runTracker({ action: 'changes', platform: 'gongfeng' }, {}, deps)
    assert.match(changes, /上次查看以来的变化/)
  } finally {
    fs.rmSync(repo, { recursive: true, force: true })
  }
})

test('M5: ticket_run refuses a ticket whose dependsOn tickets are not done; force: true overrides', async () => {
  const state = process.env.TRACKER_STATE_DIR + '-tool-ticket-deps'
  const fsm = await import('node:fs')
  fsm.rmSync(state, { recursive: true, force: true })
  const ctx: any = { get: () => null, __stateDir: state }
  const config = { ticketsEnabled: true, writeEnabled: true, agentWrites: true, allowRepos: ['*'] }
  const invoke = (args: any) => runTracker(args, {}, { ctx, config, loadAccounts: async () => [], fetchImpl })
  const depOut = await invoke({ action: 'ticket_create', platform: 'github', project: 'alice/demo', title: 'Dependency', body: 'x' })
  const depId = /ticketId: (tkt-[^\s]+)/.exec(depOut)![1]
  const childOut = await invoke({
    action: 'ticket_create',
    platform: 'github',
    project: 'alice/demo',
    title: 'Child',
    body: 'x',
    dependsOn: [depId]
  })
  const childId = /ticketId: (tkt-[^\s]+)/.exec(childOut)![1]
  // dependency is still queued: running the child is refused unless forced
  await assert.rejects(
    () => invoke({ action: 'ticket_run', ticketId: childId, dryRun: true }),
    (error: any) => error.code === 'conflict' && error.message.includes(depId) && /force: true/.test(error.message)
  )
  const forced = await invoke({ action: 'ticket_run', ticketId: childId, dryRun: true, force: true })
  assert.match(forced, /dry-run/)
  // once the dependency is done, an unforced run is allowed
  const data = JSON.parse(fsm.readFileSync(state + '/tickets.json', 'utf8'))
  const dep = data.tickets.find((t: any) => t.id === depId)
  dep.state = 'done'
  fsm.writeFileSync(state + '/tickets.json', JSON.stringify(data))
  const allowed = await invoke({ action: 'ticket_run', ticketId: childId, dryRun: true })
  assert.match(allowed, /dry-run/)
})

test('dryRun ticket_run still checks dependsOn (unforced)', async () => {
  const state = process.env.TRACKER_STATE_DIR + '-tool-ticket-deps2'
  const fsm = await import('node:fs')
  fsm.rmSync(state, { recursive: true, force: true })
  const ctx: any = { get: () => null, __stateDir: state }
  const config = { ticketsEnabled: true, writeEnabled: true, agentWrites: true, allowRepos: ['*'] }
  const invoke = (args: any) => runTracker(args, {}, { ctx, config, loadAccounts: async () => [], fetchImpl })
  const depOut = await invoke({ action: 'ticket_create', platform: 'github', project: 'alice/demo', title: 'Dep', body: 'x' })
  const depId = /ticketId: (tkt-[^\s]+)/.exec(depOut)![1]
  const childOut = await invoke({
    action: 'ticket_create',
    platform: 'github',
    project: 'alice/demo',
    title: 'Child',
    body: 'x',
    dependsOn: [depId]
  })
  const id = /ticketId: (tkt-[^\s]+)/.exec(childOut)![1]
  await assert.rejects(
    () => invoke({ action: 'ticket_run', ticketId: id, dryRun: true }),
    (error: any) => error.code === 'conflict' && error.message.includes(depId)
  )
})

test('ticket_sessions_archive is a local-only one-shot cleanup with dryRun', async () => {
  assert.ok(TRACKER_TOOL.parameters.properties.action.enum.includes('ticket_sessions_archive'))
  const state = process.env.TRACKER_STATE_DIR + '-tool-archive'
  const fs = await import('node:fs')
  fs.rmSync(state, { recursive: true, force: true })
  const ctx: any = { get: () => null, __stateDir: state }
  const config = { ticketsEnabled: true, writeEnabled: true, agentWrites: true, allowRepos: ['*'] }
  const dry = await runTracker(
    { action: 'ticket_sessions_archive', dryRun: true },
    {},
    { ctx, config, loadAccounts: async () => [], fetchImpl }
  )
  assert.match(dry, /dryRun/)
  assert.match(dry, /会话总数: 0/)
  const out = await runTracker({ action: 'ticket_sessions_archive' }, {}, { ctx, config, loadAccounts: async () => [], fetchImpl })
  assert.match(out, /历史工单会话归档/)
  assert.match(out, /归档成功: 0/)
})

test('flow tool derives checks-waiting / checks-failed stages and shows a CI summary', async () => {
  const state = process.env.TRACKER_STATE_DIR + '-flow-checks'
  fs.rmSync(state, { recursive: true, force: true })
  const ctx = { get: () => null, __stateDir: state }
  const config = { ticketsEnabled: true }
  const { createTicket, patchTicket } = await import('../../src/host/services/tickets.ts')
  const { ticket } = await createTicket(ctx, config, { platform: 'github', project: 'alice/demo', title: 'CI flow', number: 5 })
  const deps = { ctx, config, loadAccounts: async () => [], fetchImpl: async () => json({}) }
  const waiting = await patchTicket(ctx, config, ticket.id, {
    state: 'done',
    prNumber: 77,
    checks: {
      state: 'pending',
      checks: [{ name: 'ci', status: 'in_progress', conclusion: null, url: '' }],
      at: '2026-01-01T00:00:00Z',
      timedOut: false
    }
  })
  assert.ok(waiting)
  const out1 = await runTracker({ action: 'flow', ticketId: ticket.id }, {}, deps)
  assert.match(out1, /checks-waiting/)
  assert.match(out1, /- CI: pending · 1 项/)
  assert.match(out1, /## CI 检查/)
  assert.match(out1, /\[in_progress\] ci/)
  await patchTicket(ctx, config, ticket.id, {
    checks: {
      state: 'failure',
      checks: [{ name: 'ci', status: 'completed', conclusion: 'failure', url: 'https://ci.example/1' }],
      at: '2026-01-01T00:01:00Z',
      timedOut: false
    }
  })
  const out2 = await runTracker({ action: 'flow', ticketId: ticket.id }, {}, deps)
  assert.match(out2, /checks-failed/)
  assert.match(out2, /- CI: failure · 1 项/)
  assert.match(out2, /https:\/\/ci.example\/1/)
  await patchTicket(ctx, config, ticket.id, {
    checks: {
      state: 'success',
      checks: [{ name: 'ci', status: 'completed', conclusion: 'success', url: '' }],
      at: '2026-01-01T00:02:00Z',
      timedOut: false
    }
  })
  const out3 = await runTracker({ action: 'flow', ticketId: ticket.id }, {}, deps)
  assert.doesNotMatch(out3, /checks-waiting|checks-failed/)
  assert.match(out3, /- CI: success · 1 项/)
  fs.rmSync(state, { recursive: true, force: true })
})

test('baseRef is accepted by ticket_create / flow_start and rejected when unsafe', async () => {
  const state = process.env.TRACKER_STATE_DIR + '-baseref-tool'
  fs.rmSync(state, { recursive: true, force: true })
  const ctx = { get: () => null, __stateDir: state }
  const config = { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'], agentWrites: true }
  const deps = { ctx, config, loadAccounts: async () => [{ platform: 'github', token: 't' }], fetchImpl }
  const out = await runTracker(
    { action: 'ticket_create', platform: 'github', project: 'alice/demo', title: 'with base', baseRef: 'origin/main' },
    {},
    deps
  )
  assert.match(out, /已创建/)
  const { listTickets } = await import('../../src/host/services/tickets.ts')
  const listed = await listTickets(ctx, config, {})
  assert.equal(listed.items[0].baseRef, 'origin/main')
  for (const bad of ['../etc', '-x', 'a\\b', 'a b', 'a?b']) {
    await assert.rejects(
      () => runTracker({ action: 'ticket_create', platform: 'github', project: 'alice/demo', title: 'bad', baseRef: bad }, {}, deps),
      /baseRef must be a plain branch\/remote ref/
    )
    await assert.rejects(
      () => runTracker({ action: 'flow_start', platform: 'github', project: 'alice/demo', number: 5, baseRef: bad }, {}, deps),
      /baseRef must be a plain branch\/remote ref/
    )
  }
  fs.rmSync(state, { recursive: true, force: true })
})
