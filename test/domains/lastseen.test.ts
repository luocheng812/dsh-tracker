/** lastSeen incremental digest (#31): pure helpers, stateDir cursor store and the /changes routes. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  advanceCursor,
  buildChangesDigest,
  changedSince,
  collectChanges,
  digestCounts,
  markLastSeen,
  normalizeLastSeen,
  readLastSeen,
  renderChanges
} from '../../src/host/services/lastseen.ts'
import { createRoutes } from '../../src/host/routes/index.ts'

function tempState() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-lastseen-'))
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) }
}

test('normalizeLastSeen keeps valid ISO timestamps and drops garbage', () => {
  assert.deepEqual(normalizeLastSeen({ platforms: { github: '2026-12-24T00:00:00Z', gitee: 'nope' } }), {
    v: 1,
    platforms: { github: '2026-12-24T00:00:00.000Z' }
  })
  assert.deepEqual(normalizeLastSeen(null), { v: 1, platforms: {} })
})

test('advanceCursor never moves a cursor backwards', () => {
  const next = advanceCursor({ platforms: { github: '2026-12-24T00:00:00Z' } }, 'github', '2026-12-25T00:00:00Z')
  assert.equal(next.github, '2026-12-25T00:00:00.000Z')
  const back = advanceCursor({ platforms: { github: '2026-12-25T00:00:00Z' } }, 'github', '2026-12-24T00:00:00Z')
  assert.equal(back.github, '2026-12-25T00:00:00.000Z')
})

test('changedSince keeps strictly newer items, newest first, and ignores invalid timestamps', () => {
  const items = [
    { number: 1, updatedAt: '2026-12-23T00:00:00Z' },
    { number: 2, updatedAt: '2026-12-25T00:00:00Z' },
    { number: 3, updatedAt: '2026-12-24T00:00:00Z' },
    { number: 4, updatedAt: null },
    { number: 5, updatedAt: '2026-12-24T00:00:00Z' }
  ]
  assert.deepEqual(
    changedSince(items, '2026-12-24T00:00:00Z').map((i) => i.number),
    [2]
  )
  assert.equal(changedSince(items, '2026-12-24T00:00:00Z').length, 1)
  assert.deepEqual(digestCounts([{ kind: 'issue' }, { kind: 'pr' }, { kind: 'pr' }]), { issue: 1, pr: 2, total: 3 })
})

test('buildChangesDigest reports firstRun with no baseline and never invents items', () => {
  const value = buildChangesDigest({ firstRun: true, items: [{ kind: 'issue', number: 1, updatedAt: '2026-12-25T00:00:00Z' }] })
  assert.equal(value.firstRun, true)
  assert.equal(value.since, null)
  assert.equal(value.items.length, 0)
  assert.equal(value.counts.total, 0)
  assert.ok(value.baselineAt)
  const text = renderChanges(value)
  assert.match(text, /上次查看以来的变化/)
  assert.match(text, /还没有基线/)
})

test('buildChangesDigest filters newer items and limits them; renderChanges lists them', () => {
  const items = [
    {
      platform: 'github',
      kind: 'pr',
      number: 30,
      project: 'o/r',
      title: 'links',
      state: 'merged',
      updatedAt: '2026-12-25T00:00:00Z',
      url: 'https://x/30'
    },
    {
      platform: 'github',
      kind: 'issue',
      number: 31,
      project: 'o/r',
      title: 'lastSeen',
      state: 'open',
      updatedAt: '2026-12-23T00:00:00Z',
      url: 'https://x/31'
    }
  ]
  const value: any = buildChangesDigest({ since: '2026-12-24T00:00:00Z', firstRun: false, items, limit: 20 })
  assert.equal(value.items.length, 1)
  assert.equal(value.items[0].number, 30)
  assert.deepEqual(value.counts, { issue: 0, pr: 1, total: 1 })
  const text = renderChanges(value)
  assert.match(text, /github:o\/r !30/)
  assert.match(text, /links/)
  assert.doesNotMatch(text, /lastSeen/)
})

test('readLastSeen / markLastSeen persist the cursor in stateDir only', async () => {
  const tmp = tempState()
  try {
    const ctx = { get: () => null, __stateDir: tmp.dir }
    assert.deepEqual((await readLastSeen(ctx, {})).platforms, {})
    const saved = await markLastSeen(ctx, {}, { at: '2026-12-24T00:00:00Z', platforms: ['github'] })
    assert.equal(saved.platforms.github, '2026-12-24T00:00:00.000Z')
    assert.ok(fs.existsSync(path.join(tmp.dir, 'lastSeen.json')))
    const again = await readLastSeen(ctx, {})
    assert.equal(again.platforms.github, '2026-12-24T00:00:00.000Z')
    await markLastSeen(ctx, {}, { at: '2026-12-23T00:00:00Z', platforms: ['github'] })
    assert.equal((await readLastSeen(ctx, {})).platforms.github, '2026-12-24T00:00:00.000Z')
  } finally {
    tmp.cleanup()
  }
})

test('markLastSeen without explicit platforms refreshes all stored platforms (gongfeng included)', async () => {
  const tmp = tempState()
  try {
    const ctx = { get: () => null, __stateDir: tmp.dir }
    await markLastSeen(ctx, {}, { at: '2026-12-23T00:00:00Z', platforms: ['github', 'gongfeng'] })
    const saved = await markLastSeen(ctx, {}, { at: '2026-12-24T00:00:00Z' })
    assert.equal(saved.platforms.github, '2026-12-24T00:00:00.000Z')
    assert.equal(saved.platforms.gongfeng, '2026-12-24T00:00:00.000Z')
  } finally {
    tmp.cleanup()
  }
})

test('collectChanges uses capability/optional-method checks, not hardcoded github platform names', async () => {
  const gongfeng = {
    platform: 'gongfeng',
    host: 'git.woa.com',
    capabilities: { inbox: { list: true } },
    async listInbox() {
      return {
        pages: {
          assigned: [
            {
              platform: 'gongfeng',
              host: 'git.woa.com',
              kind: 'issue',
              number: 2,
              project: 'team/demo',
              title: 'newer',
              state: 'open',
              updatedAt: '2026-12-25T00:00:00Z',
              url: ''
            },
            {
              platform: 'gongfeng',
              host: 'git.woa.com',
              kind: 'issue',
              number: 1,
              project: 'team/demo',
              title: 'older',
              state: 'open',
              updatedAt: '2026-12-23T00:00:00Z',
              url: ''
            }
          ]
        },
        errors: []
      }
    }
  }
  const gitee = { platform: 'gitee', host: 'gitee.com', capabilities: { issues: {}, milestones: {}, pulls: {}, reviewVerdicts: [] } }
  const value: any = await collectChanges({ adapters: [gongfeng, gitee], store: { platforms: { gongfeng: '2026-12-24T00:00:00Z' } } })
  assert.equal(value.firstRun, false)
  assert.equal(value.items.length, 1)
  assert.equal(value.items[0].number, 2)
  assert.deepEqual(value.platforms, [{ platform: 'gongfeng', since: '2026-12-24T00:00:00Z' }])
  assert.ok(value.errors.some((e: any) => e.platform === 'gitee' && e.code === 'unsupported'))
  assert.match(renderChanges(value), /gongfeng:team\/demo #2 \[open\] newer/)
})

function mockFetch(handler: (url: string, init: any) => any) {
  const calls: { url: string; method: string }[] = []
  const fetchImpl = async (url: any, init: any = {}) => {
    calls.push({ url: String(url), method: init.method ?? 'GET' })
    const result = await handler(String(url), init)
    return new Response(JSON.stringify(result.body ?? {}), {
      status: result.status ?? 200,
      headers: { 'content-type': 'application/json' }
    })
  }
  return { fetchImpl: fetchImpl as any, calls }
}

function routesWith(fetchImpl: any, config: any = {}) {
  const { routes } = createRoutes({
    ctx: { get: () => null },
    config,
    loadAccounts: async () => [{ platform: 'github', token: 't' }],
    fetchImpl
  })
  return (name: string) => routes.find((r) => r.path.endsWith('/' + name))
}

test('GET /changes is a first-run baseline with no cursor, then reports newer inbox items after mark', async () => {
  const tmp = tempState()
  try {
    const { fetchImpl, calls } = mockFetch((url) => {
      const q = new URL(url).searchParams.get('q') ?? ''
      if (q.includes('assignee:@me'))
        return {
          body: {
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
          }
        }
      return { body: { total_count: 0, items: [] } }
    })
    const route = routesWith(fetchImpl, { stateDir: tmp.dir })
    const changes = route('changes')
    const mark = route('changes/mark')
    assert.ok(changes && mark)
    // No cursor yet: firstRun, and no upstream call is made.
    const first = await (await changes.fetch(new Request('http://x/api/dsh-tracker/changes'))).json()
    assert.equal(first.ok, true)
    assert.equal(first.value.firstRun, true)
    assert.equal(first.value.items.length, 0)
    assert.equal(calls.length, 0)
    // Mark advances the cursor to now (local state only).
    const marked = await mark.fetch(
      new Request('http://x/api/dsh-tracker/changes/mark', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ platform: 'github' })
      })
    )
    const mbody = await marked.json()
    assert.equal(marked.status, 200)
    assert.ok(mbody.value.lastSeenAt)
    assert.ok(fs.existsSync(path.join(tmp.dir, 'lastSeen.json')))
    // Backdate the cursor so the mocked item (2026-12-24T12:00Z) is newer than it.
    const lastseenPath = path.join(tmp.dir, 'lastSeen.json')
    const store = JSON.parse(fs.readFileSync(lastseenPath, 'utf8'))
    store.platforms.github = '2026-12-24T00:00:00Z'
    fs.writeFileSync(lastseenPath, JSON.stringify(store))
    calls.length = 0
    const after = await (await changes.fetch(new Request('http://x/api/dsh-tracker/changes?limit=10'))).json()
    assert.equal(after.value.firstRun, false)
    assert.equal(after.value.items.length, 1)
    assert.equal(after.value.items[0].number, 5)
    assert.equal(calls.length, 3)
    const bad = await changes.fetch(new Request('http://x/api/dsh-tracker/changes?limit=0'))
    assert.equal(bad.status, 400)
  } finally {
    tmp.cleanup()
  }
})

test('GET /changes keeps the cursor unchanged when an upstream query fails', async () => {
  const tmp = tempState()
  try {
    fs.writeFileSync(path.join(tmp.dir, 'lastSeen.json'), JSON.stringify({ v: 1, platforms: { github: '2026-12-24T00:00:00Z' } }))
    const { fetchImpl } = mockFetch(() => ({ status: 500, body: { message: 'boom' } }))
    const route = routesWith(fetchImpl, { stateDir: tmp.dir })
    const changes = route('changes')
    assert.ok(changes)
    const res = await changes.fetch(new Request('http://x/api/dsh-tracker/changes'))
    const body = await res.json()
    assert.equal(res.status, 200)
    assert.ok(body.value.errors.length > 0)
    const stored = JSON.parse(fs.readFileSync(path.join(tmp.dir, 'lastSeen.json'), 'utf8'))
    assert.equal(stored.platforms.github, '2026-12-24T00:00:00Z')
  } finally {
    tmp.cleanup()
  }
})

test('POST /changes/mark rejects a platform that is not connected', async () => {
  const tmp = tempState()
  try {
    const route = routesWith(mockFetch(() => ({ body: {} })).fetchImpl, { stateDir: tmp.dir })
    const mark = route('changes/mark')
    assert.ok(mark)
    const res = await mark.fetch(
      new Request('http://x/api/dsh-tracker/changes/mark', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ platform: 'gitee' })
      })
    )
    assert.equal(res.status, 400)
  } finally {
    tmp.cleanup()
  }
})
