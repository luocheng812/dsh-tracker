/** Cross-repo read-only inbox (#26): pure helpers + GitHub adapter queries. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { INBOX_QUERIES, buildInbox, groupInbox, mapInboxItem, renderInbox } from '../../src/host/domain/inbox.ts'
import { createGithubAdapter, CAPABILITIES } from '../../src/host/platforms/github.ts'

function mockFetch(handler: (url: string, init: any) => any) {
  const calls: { url: string; method: string }[] = []
  const fetchImpl = async (url: any, init: any = {}) => {
    calls.push({ url: String(url), method: init.method ?? 'GET' })
    const result = await handler(String(url), init)
    return new Response(JSON.stringify(result.body), { status: result.status ?? 200, headers: { 'content-type': 'application/json' } })
  }
  return { fetchImpl: fetchImpl as any, calls }
}

test('inbox queries are the three read-only GitHub Search queries; capability is declared', () => {
  assert.equal(INBOX_QUERIES.assigned, 'is:issue is:open assignee:@me')
  assert.equal(INBOX_QUERIES.reviewRequested, 'is:pr is:open review-requested:@me')
  assert.equal(INBOX_QUERIES.ciFailing, 'is:pr is:open author:@me status:failure')
  assert.equal(CAPABILITIES.inbox.list, true)
})

test('mapInboxItem normalises a GitHub Search item: repo from repository_url, PR vs issue, draft, labels', () => {
  const issue = mapInboxItem(
    {
      number: 5,
      title: 'Fix it',
      state: 'open',
      repository_url: 'https://api.github.com/repos/alice/demo',
      html_url: 'https://github.com/alice/demo/issues/5',
      user: { login: 'bob' },
      updated_at: '2026-12-24T01:00:00Z',
      labels: [{ name: 'bug' }]
    },
    { bucket: 'assigned' }
  )
  assert.equal(issue.kind, 'issue')
  assert.equal(issue.project, 'alice/demo')
  assert.equal(issue.number, 5)
  assert.equal(issue.bucket, 'assigned')
  assert.equal(issue.host, 'github.com')
  assert.deepEqual(issue.labels, ['bug'])
  assert.equal(issue.isDraft, false)
  const pr = mapInboxItem(
    {
      number: 7,
      title: 'PR',
      state: 'open',
      draft: true,
      repository_url: 'https://api.github.com/repos/alice/demo',
      pull_request: { url: 'x' },
      html_url: 'https://github.com/alice/demo/pull/7'
    },
    { bucket: 'reviewRequested' }
  )
  assert.equal(pr.kind, 'pr')
  assert.equal(pr.isDraft, true)
})

test('mapInboxItem accepts platform and host from the caller (gongfeng entry)', () => {
  const item = mapInboxItem(
    {
      number: 3,
      title: 'gf',
      state: 'open',
      repository_url: 'https://git.woa.com/api/v3/projects/team%2Fdemo',
      html_url: 'https://git.woa.com/team/demo/issues/3',
      user: { login: 'alice' },
      updated_at: '2026-12-24T01:00:00Z',
      labels: ['bug']
    },
    { bucket: 'assigned', platform: 'gongfeng', host: 'git.woa.com' }
  )
  assert.equal(item.platform, 'gongfeng')
  assert.equal(item.host, 'git.woa.com')
  assert.deepEqual(item.labels, ['bug'])
})

test('groupInbox and buildInbox keep buckets ordered and counts consistent', () => {
  const items = [
    mapInboxItem({ number: 1, title: 'a', repository_url: 'https://api.github.com/repos/a/b', pull_request: {} }, { bucket: 'ciFailing' }),
    mapInboxItem({ number: 2, title: 'b', repository_url: 'https://api.github.com/repos/a/b' }, { bucket: 'assigned' })
  ]
  const grouped = groupInbox(items)
  assert.equal(grouped.counts.assigned, 1)
  assert.equal(grouped.counts.reviewRequested, 0)
  assert.equal(grouped.counts.ciFailing, 1)
  assert.equal(grouped.counts.total, 2)
  const value = buildInbox({ items, errors: [] })
  assert.equal(value.counts.total, 2)
  assert.equal(value.buckets.ciFailing.length, 1)
  const text = renderInbox(value)
  assert.match(text, /指给我/)
  assert.match(text, /请我评审/)
  assert.match(text, /CI 失败/)
  assert.match(text, /github:a\/b !1/)
  assert.match(text, /github:a\/b #2/)
})

test('GitHub listInbox sends the three Search queries and maps each bucket', async () => {
  const { fetchImpl, calls } = mockFetch((url) => {
    const q = new URL(url).searchParams.get('q') ?? ''
    if (q.includes('assignee:@me'))
      return {
        body: {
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
        }
      }
    if (q.includes('review-requested:@me'))
      return {
        body: {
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
        }
      }
    return { body: { total_count: 0, items: [] } }
  })
  const adapter = createGithubAdapter({ token: 't', fetchImpl })
  assert.ok(adapter.listInbox)
  const result = await adapter.listInbox({ limit: 10 })
  assert.equal(calls.length, 3)
  for (const call of calls) {
    const u = new URL(call.url)
    assert.equal(u.pathname, '/search/issues')
    assert.equal(u.searchParams.get('per_page'), '10')
    assert.equal(u.searchParams.get('sort'), 'updated')
  }
  assert.equal(result.pages.assigned.length, 1)
  assert.equal(result.pages.reviewRequested.length, 1)
  assert.equal(result.pages.ciFailing.length, 0)
  assert.equal(result.errors.length, 0)
  const value = buildInbox({ items: [...result.pages.assigned, ...result.pages.reviewRequested, ...result.pages.ciFailing] })
  assert.equal(value.counts.assigned, 1)
  assert.equal(value.counts.reviewRequested, 1)
  const text = renderInbox(value)
  assert.match(text, /assigned issue/)
  assert.match(text, /review me/)
  assert.match(text, /\[open \[draft\]\]/)
})

test('one failing inbox bucket reports the error but the other buckets still load', async () => {
  const { fetchImpl } = mockFetch((url) => {
    const q = new URL(url).searchParams.get('q') ?? ''
    if (q.includes('review-requested')) return { status: 502, body: { message: 'bad gateway' } }
    return { body: { total_count: 0, items: [] } }
  })
  const adapter = createGithubAdapter({ token: 't', fetchImpl })
  assert.ok(adapter.listInbox)
  const result = await adapter.listInbox({ limit: 5 })
  assert.equal(result.errors.length, 1)
  assert.equal(result.errors[0].bucket, 'reviewRequested')
  assert.equal(result.errors[0].code, 'unavailable')
  assert.equal(Object.keys(result.pages).length, 2)
})

test('renderInbox prints explicit empty sections and the platform prefix when present', () => {
  const value = buildInbox({ items: [] })
  const text = renderInbox(value)
  assert.match(text, /## 指给我 \(0\)\n\(无\)/)
  assert.match(text, /## 请我评审 \(0\)/)
  assert.match(text, /## 我的 PR CI 失败 \(0\)/)
})
