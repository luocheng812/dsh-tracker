/** Weekly / standup digest (#34): pure helpers, Search collection and GET /digest. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildDigest,
  collectDigest,
  digestQueries,
  mapDigestItem,
  renderDigestMarkdown,
  windowStart
} from '../../src/host/domain/digest.ts'
import { createRoutes } from '../../src/host/routes/index.ts'
import { createGithubAdapter } from '../../src/host/platforms/github.ts'

test('windowStart returns the inclusive UTC date N days back and clamps days to 1..30', () => {
  const now = Date.parse('2026-12-24T12:00:00Z')
  assert.equal(windowStart(7, now), '2026-12-17')
  assert.equal(windowStart(1, now), '2026-12-23')
  assert.equal(windowStart(99, now), '2026-11-24')
  assert.equal(windowStart(0, now), '2026-12-17') // 0/NaN falls back to the default 7
})

test('digestQueries uses the four read-only GitHub Search queries with the since date', () => {
  const q = digestQueries('2026-12-17')
  assert.equal(q.merged, 'is:pr is:merged author:@me merged:>=2026-12-17')
  assert.equal(q.closedIssues, 'is:issue is:closed assignee:@me closed:>=2026-12-17')
  assert.equal(q.openedPullRequests, 'is:pr author:@me created:>=2026-12-17')
  assert.equal(q.openedIssues, 'is:issue author:@me created:>=2026-12-17')
})

test('mapDigestItem normalizes a Search result (repo from repository_url, PR vs issue)', () => {
  const pr = mapDigestItem(
    {
      number: 7,
      title: 'T',
      state: 'closed',
      repository_url: 'https://api.github.com/repos/alice/demo',
      html_url: 'https://github.com/alice/demo/pull/7',
      pull_request: {},
      updated_at: '2026-12-20T10:00:00Z',
      closed_at: '2026-12-21T10:00:00Z'
    },
    { section: 'merged' }
  )
  assert.equal(pr.kind, 'pr')
  assert.equal(pr.project, 'alice/demo')
  assert.equal(pr.section, 'merged')
  assert.equal(pr.closedAt, '2026-12-21T10:00:00.000Z')
})

test('buildDigest fills every section and counts and includes the rendered markdown', () => {
  const value = buildDigest({
    days: 7,
    now: Date.parse('2026-12-24T12:00:00Z'),
    sections: {
      merged: [
        {
          section: 'merged',
          kind: 'pr',
          platform: 'github',
          project: 'alice/demo',
          number: 7,
          title: 'merged PR',
          url: 'https://x/7',
          updatedAt: '2026-12-20T00:00:00Z'
        }
      ],
      closedIssues: [],
      openedPullRequests: [],
      openedIssues: [
        {
          section: 'openedIssues',
          kind: 'issue',
          platform: 'github',
          project: 'alice/demo',
          number: 8,
          title: 'new issue',
          url: 'https://x/8',
          updatedAt: '2026-12-21T00:00:00Z'
        }
      ]
    }
  })
  assert.equal(value.since, '2026-12-17')
  assert.equal(value.until, '2026-12-24')
  assert.equal(value.counts.total, 2)
  assert.equal(value.counts.merged, 1)
  assert.equal(value.counts.openedIssues, 1)
  assert.match(value.markdown, /周报 \/ 站会摘要/)
  assert.match(value.markdown, /## 已合并 PR \(1\)/)
  assert.match(value.markdown, /alice\/demo !7 merged PR/)
  assert.match(value.markdown, /\uFF08无\uFF09/)
  assert.equal(renderDigestMarkdown(value), value.markdown)
})

test('collectDigest runs the four queries per search-capable adapter and marks others unsupported', async () => {
  const calls: string[] = []
  const adapter = {
    platform: 'github',
    async searchIssues(query: string) {
      calls.push(query)
      if (query.includes('is:merged'))
        return {
          items: [
            {
              number: 7,
              title: 'm',
              state: 'closed',
              repository_url: 'https://api.github.com/repos/alice/demo',
              pull_request: {},
              updated_at: '2026-12-20T00:00:00Z'
            }
          ]
        }
      return { items: [] }
    }
  }
  const value = await collectDigest({ adapters: [adapter, { platform: 'gitee' }], now: Date.parse('2026-12-24T12:00:00Z') })
  assert.equal(calls.length, 4)
  assert.equal(value.counts.merged, 1)
  assert.equal(value.counts.total, 1)
  assert.ok(value.errors.some((e: any) => e.platform === 'gitee' && e.code === 'unsupported'))
  assert.ok(value.markdown.includes('alice/demo !7 m'))
})

test('collectDigest keeps the other sections when one query fails', async () => {
  const adapter = {
    platform: 'github',
    async searchIssues(query: string) {
      if (query.includes('is:closed')) throw Object.assign(new Error('boom'), { code: 'unavailable' })
      return { items: [] }
    }
  }
  const value = await collectDigest({ adapters: [adapter] })
  assert.equal(value.errors.length, 1)
  assert.equal(value.errors[0].section, 'closedIssues')
  assert.equal(value.counts.total, 0)
})

test('GitHub adapter searchIssues calls /search/issues with the query and limit', async () => {
  const calls: string[] = []
  const fetchImpl = async (url: any) => {
    calls.push(String(url))
    return new Response(
      JSON.stringify({
        total_count: 1,
        items: [{ number: 1, title: 'x', state: 'closed', repository_url: 'https://api.github.com/repos/a/b', pull_request: {} }]
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )
  }
  const adapter = createGithubAdapter({ token: 't', fetchImpl: fetchImpl as any })
  assert.ok(adapter.searchIssues)
  const result = await adapter.searchIssues('is:pr is:merged author:@me', { limit: 12 })
  const u = new URL(calls[0])
  assert.equal(u.pathname, '/search/issues')
  assert.equal(u.searchParams.get('q'), 'is:pr is:merged author:@me')
  assert.equal(u.searchParams.get('per_page'), '12')
  assert.equal(result.total, 1)
  assert.equal(result.items.length, 1)
})

test('GET /digest rejects invalid days and returns the digest for valid windows', async () => {
  const fetchImpl = async (url: any) => {
    const u = new URL(String(url))
    if (u.pathname === '/search/issues')
      return new Response(JSON.stringify({ total_count: 0, items: [] }), { status: 200, headers: { 'content-type': 'application/json' } })
    return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } })
  }
  const { routes } = createRoutes({
    ctx: { get: () => null },
    config: {},
    loadAccounts: async () => [{ platform: 'github', token: 't' }],
    fetchImpl: fetchImpl as any
  })
  const route = routes.find((r) => r.path.endsWith('/digest'))
  assert.ok(route)
  const res = await route.fetch(new Request('http://x/api/dsh-tracker/digest?days=14'))
  const body = await res.json()
  assert.equal(res.status, 200)
  assert.equal(body.value.days, 14)
  assert.equal(body.value.counts.total, 0)
  assert.ok(body.value.markdown.includes('14 天'))
  assert.equal((await route.fetch(new Request('http://x/api/dsh-tracker/digest?days=0'))).status, 400)
  assert.equal((await route.fetch(new Request('http://x/api/dsh-tracker/digest?days=31'))).status, 400)
})
