/** project_hub read-only agent tool: schema, registration through ctx.inject(['tools']), action outputs. */
import os from 'node:os'
import path from 'node:path'
process.env.PROJECT_HUB_STATE_DIR = path.join(os.tmpdir(), 'dsh-project-hub-tool-test-' + process.pid)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../index.js'
import { PROJECT_HUB_TOOL, createProjectHubTool, runProjectHub, TOOL_NAME } from '../lib/tools.js'

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

const calls = []
const fetchImpl = async (url, init = {}) => {
  calls.push({ url: String(url), method: init.method ?? 'GET' })
  const u = String(url)
  if (u.endsWith('/user')) return json({ login: 'alice', name: 'Alice' })
  if (u.includes('/user/repos'))
    return json([{ id: 1, full_name: 'alice/demo', html_url: 'https://github.com/alice/demo', default_branch: 'main', private: false, description: 'demo repo' }])
  if (u.includes('/issues/5/comments')) return json([{ id: 1, body: 'same problem', user: { login: 'carol' }, created_at: '2026-12-20T11:00:00Z' }])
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
  if (u.includes('/issues')) return json([{ number: 5, title: 'A bug', state: 'open', user: { login: 'bob' }, labels: [], html_url: 'https://github.com/alice/demo/issues/5' }])
  if (u.includes('/commits/abc/check-runs'))
    return json({ total_count: 1, check_runs: [{ id: 1, name: 'ci', status: 'completed', conclusion: 'success', details_url: 'https://ci.example/1' }] })
  if (u.includes('/commits/abc/status')) return json({ state: 'success', statuses: [] })
  if (u.includes('/pulls/7/comments')) return json([{ id: 3, body: 'nit on line', path: 'a.js', line: 9, user: { login: 'carol' }, created_at: '2026-12-20T12:00:00Z' }])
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
  if (u.includes('/milestones')) return json([{ number: 3, title: 'v1', state: 'open', description: 'first', due_on: '2026-12-31T00:00:00Z', open_issues: 2, closed_issues: 1 }])
  return json({ message: 'not found' }, 404)
}

function run(args) {
  calls.length = 0
  return runProjectHub(args, {}, { ctx: { get: () => null }, config: {}, loadAccounts: async () => [{ platform: 'github', token: 't' }], fetchImpl })
}

test('tool definition has a valid name, strict schema and renderer', () => {
  assert.equal(PROJECT_HUB_TOOL.name, TOOL_NAME)
  assert.equal(PROJECT_HUB_TOOL.parameters.type, 'object')
  assert.deepEqual(PROJECT_HUB_TOOL.parameters.required, ['action'])
  assert.equal(PROJECT_HUB_TOOL.parameters.additionalProperties, false)
  assert.ok(PROJECT_HUB_TOOL.parameters.properties.action.enum.includes('issues'))
  assert.equal(typeof PROJECT_HUB_TOOL.output.render, 'function')
  const rendered = PROJECT_HUB_TOOL.output.render({}, 'hello')
  assert.deepEqual(rendered, [{ type: 'text', text: 'hello' }])
  assert.ok(PROJECT_HUB_TOOL.timeoutMs > 0)
})

test('status reports connected accounts and read-only policy', async () => {
  const out = await run({ action: 'status' })
  assert.match(out, /github: 已连接 @alice/)
  assert.match(out, /写操作: 关闭（只读）/)
})

test('status with writes on reports writable policy and allowRepos', async () => {
  const out = await runProjectHub(
    { action: 'status' },
    {},
    { ctx: { get: () => null }, config: { writeEnabled: true, allowRepos: [], dryRun: false }, loadAccounts: async () => [{ platform: 'github', token: 't' }], fetchImpl }
  )
  assert.match(out, /写操作: 已开启/)
  assert.match(out, /allowRepos: 不限/)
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
  const tool = createProjectHubTool({ get: () => null }, {})
  const out = await tool.execute({ action: 'nope' }, {})
  assert.match(out, /错误 \(invalid\)/)
  const out2 = await tool.execute({ action: 'issues' }, {})
  assert.match(out2, /错误 \(invalid\)/)
  const out3 = await tool.execute({ action: 'issues', platform: 'github', project: '../evil' }, {})
  assert.match(out3, /错误 \(invalid\)/)
})

test('apply registers the tool when tools service is present and unwinds on dispose', async () => {
  const registered = []
  const effects = []
  const injected = []
  const connection = { fetch: { register: () => () => {} } }
  const ctx = {
    get(name) {
      return name === 'connection' ? connection : null
    },
    effect(fn, label) {
      effects.push({ label, dispose: fn() })
      return effects.at(-1).dispose
    },
    inject(names, cb) {
      injected.push(names)
      cb({
        tools: {
          register: (tool) => {
            registered.push(tool)
            return () => {
              registered.length = 0
            }
          }
        },
        effect(fn, label) {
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
  assert.equal(registered[0].name, 'project_hub')
  assert.ok(effects.some((e) => e.label === 'dsh-project-hub: tool'))
})

test('apply still installs routes when ctx.inject is absent', () => {
  const routes = []
  const ctx = {
    get: (name) =>
      name === 'connection'
        ? {
            fetch: {
              register: (r) => {
                routes.push(r)
                return () => {}
              }
            }
          }
        : null,
    effect: (fn) => fn()
  }
  apply(ctx, {})
  assert.equal(routes.length, 29)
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

test('apply registers a runtime project-hub skill when the skills service is present', async () => {
  const { registerProjectHubSkill, SKILL_NAME } = await import('../lib/skill.js')
  const registered = []
  const connection = { fetch: { register: () => () => {} } }
  const ctx = {
    get: (name) => (name === 'connection' ? connection : null),
    effect: (fn) => fn(),
    inject(names, cb) {
      if (names[0] === 'skills')
        cb({
          skills: {
            register: (skill) => {
              registered.push(skill)
              return () => {}
            }
          },
          effect: (fn) => fn()
        })
    }
  }
  apply(ctx, {})
  assert.equal(registered.length, 1)
  assert.equal(registered[0].name, SKILL_NAME)
  assert.equal(registered[0].name, 'project-hub')
  assert.equal(registered[0].provider, 'dsh-project-hub')
  assert.match(registered[0].content, /pull_checks/)
  assert.match(registered[0].content, /cordis\.patch\.yml/)
  assert.equal(typeof registerProjectHubSkill, 'function')
})
