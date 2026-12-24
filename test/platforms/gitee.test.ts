import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGiteeAdapter, mapIssue, mapPull, mapMilestone } from '../../src/host/platforms/gitee.ts'

const ref = { platform: 'gitee', host: 'gitee.com', path: 'luocheng812/quantra', id: 'luocheng812/quantra' }

type Handler = (url: string, init?: any) => { status?: number; body: any }

function mockFetch(handler: Handler) {
  const calls: { url: string; method: string; body: any }[] = []
  const fetchImpl = (async (url: any, init: any = {}) => {
    calls.push({ url: String(url), method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined })
    const result = await handler(String(url), init)
    return new Response(JSON.stringify(result.body), { status: result.status ?? 200, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  return { fetchImpl, calls }
}

test('mapIssue normalizes Gitee issue fields', () => {
  const issue = mapIssue(
    {
      id: 123,
      number: 7,
      title: 'Bug',
      body: 'details',
      state: 'open',
      user: { login: 'alice', name: 'Alice' },
      assignee: { login: 'bob' },
      labels: [{ name: 'bug', color: 'FF0000' }],
      milestone: { number: 2, title: 'v1', state: 'open' },
      created_at: '2026-01-02T03:04:05+08:00',
      updated_at: '2026-01-03T00:00:00Z',
      comments: 2,
      html_url: 'https://gitee.com/o/r/issues/7'
    },
    { owner: 'o', repo: 'r', host: 'gitee.com' }
  )
  assert.equal(issue.platform, 'gitee')
  assert.equal(issue.number, 7)
  const stringNumber = mapIssue(
    { id: 5, number: 'IL00OX', title: 'S', body: '', state: 'open', labels: [] },
    { owner: 'o', repo: 'r', host: 'gitee.com' }
  )
  assert.equal(stringNumber.number, 'IL00OX')
  assert.equal(stringNumber.id, '5')
  assert.equal(issue.state, 'open')
  assert.deepEqual(issue.labels, [{ name: 'bug', color: 'FF0000' }])
  assert.deepEqual(issue.milestone, { number: 2, title: 'v1', state: 'open' })
  assert.equal(issue.createdAt, '2026-01-01T19:04:05.000Z')
  assert.equal(issue.author!.login, 'alice')
  assert.equal(issue.webUrl, 'https://gitee.com/o/r/issues/7')
})

test('mapMilestone and mapPull handle Gitee shapes', () => {
  const ms = mapMilestone(
    {
      number: 3,
      title: 'M3',
      description: 'd',
      state: 'open',
      due_on: '2026-12-31T00:00:00Z',
      open_issues: 4,
      closed_issues: 2,
      html_url: 'https://gitee.com/o/r/milestones/3'
    },
    { owner: 'o', repo: 'r', host: 'gitee.com' }
  )
  assert.equal(ms.id, '3')
  assert.equal(ms.openIssues, 4)
  const merged = mapPull(
    {
      id: 9,
      number: 5,
      title: 'fix',
      state: 'merged',
      merged_at: '2026-02-01T00:00:00Z',
      head: { ref: 'fix', sha: 'abc' },
      base: { ref: 'main', sha: 'def' },
      user: { login: 'alice' },
      draft: false
    },
    { owner: 'o', repo: 'r', host: 'gitee.com' }
  )
  assert.equal(merged.state, 'merged')
  assert.equal(merged.head.sha, 'abc')
  assert.equal(merged.base.ref, 'main')
  assert.equal(merged.mergedAt, '2026-02-01T00:00:00.000Z')
})

test('createIssue uses /repos/{owner}/issues with repo in body and milestone as number', async () => {
  const { fetchImpl, calls } = mockFetch((url) => {
    if (url.includes('/repos/luocheng812/issues'))
      return { status: 201, body: { id: 1, number: 1, title: 't', body: 'b', state: 'open', labels: [], milestone: null } }
    throw new Error('unexpected ' + url)
  })
  const adapter = createGiteeAdapter({ token: 'test-token', fetchImpl })
  const created = await adapter.createIssue(ref, { title: 't', body: 'b', labels: ['bug', 'p1'], milestone: 2, assignee: 'alice' })
  assert.equal(created.number, 1)
  assert.equal(calls.length, 1)
  assert.match(calls[0]!.url, /^https:\/\/gitee\.com\/api\/v5\/repos\/luocheng812\/issues\?access_token=/)
  assert.equal(calls[0]!.method, 'POST')
  assert.deepEqual(calls[0]!.body, { repo: 'quantra', title: 't', body: 'b', labels: 'bug,p1', milestone: 2, assignee: 'alice' })
})

test('listIssues sends filters and maps a page', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({
    body: [{ id: 1, number: 1, title: 'A', body: '', state: 'open', labels: [], milestone: null }]
  }))
  const adapter = createGiteeAdapter({ token: 'test-token', fetchImpl })
  const page = await adapter.listIssues(ref, { state: 'open', milestone: 'v1', labels: 'bug', limit: 1, page: 2 })
  assert.equal(page.items.length, 1)
  assert.match(calls[0]!.url, /\/repos\/luocheng812\/quantra\/issues\?/)
  assert.match(calls[0]!.url, /milestone=v1/)
  assert.match(calls[0]!.url, /labels=bug/)
  assert.match(calls[0]!.url, /per_page=1/)
  assert.match(calls[0]!.url, /page=2/)
  assert.equal(page.page.nextPage, 3)
})

test('token is redacted from error messages and never in message text', async () => {
  const { fetchImpl } = mockFetch(() => ({ status: 401, body: { message: 'bad token test-token' } }))
  const adapter = createGiteeAdapter({ token: 'secret-token-xyz', fetchImpl })
  await assert.rejects(
    () => adapter.verifyAuth(),
    (error: any) => {
      assert.equal(error.code, 'unauthorized')
      assert.equal(error.message.includes('secret-token-xyz'), false)
      return true
    }
  )
})

test('createMilestone requires due date and sends due_on', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({
    status: 201,
    body: { number: 1, title: 'M', state: 'open', due_on: '2026-12-31T00:00:00Z' }
  }))
  const adapter = createGiteeAdapter({ token: 'test-token', fetchImpl })
  await assert.rejects(
    () => adapter.createMilestone(ref, { title: 'M' }),
    (error: any) => error.code === 'invalid'
  )
  const ms = await adapter.createMilestone(ref, { title: 'M', dueOn: '2026-12-31T00:00:00Z', description: 'd' })
  assert.equal(ms.number, 1)
  assert.deepEqual(calls[0]!.body, { title: 'M', due_on: '2026-12-31T00:00:00Z', description: 'd' })
})

test('submitReview only supports force verdict and accepts string or object extra', async () => {
  const { fetchImpl, calls } = mockFetch((url) =>
    String(url).includes('/review')
      ? { status: 201, body: {} }
      : { body: { number: 1, state: 'open', merged_at: null, head: { sha: 's' } } }
  )
  const adapter = createGiteeAdapter({ token: 'test-token', fetchImpl })
  await assert.rejects(
    () => adapter.submitReview(ref, 1, 'approve'),
    (error: any) => error.code === 'unsupported'
  )
  const result = await adapter.submitReview(ref, 1, 'force', { force: true })
  assert.equal(result.state, 'FORCED')
  const review = calls.find((c) => c.url.includes('/review'))!
  assert.match(review.url, /\/pulls\/1\/review\?/)
  assert.match(review.url, /force=true/)
  await adapter.submitReview(ref, 1, 'force', { force: false })
  assert.match(calls.at(-1)!.url, /force=false/)
})

test('mergePull checks expected head and never retries writes', async () => {
  let calls = 0
  const fetchImpl = (async (url: any, _init?: any) => {
    calls++
    if (String(url).includes('/merge')) throw Object.assign(new Error('boom'), { status: 500 })
    if (String(url).match(/\/pulls\/5(\?|$)/))
      return new Response(JSON.stringify({ number: 5, state: 'open', head: { sha: 'new', ref: 'x' } }), { status: 200 })
    throw new Error('unexpected ' + url)
  }) as typeof fetch
  const adapter = createGiteeAdapter({ token: 't', fetchImpl })
  await assert.rejects(
    () => adapter.mergePull(ref, 5, { expectedHeadSha: 'old' }),
    (error: any) => error.code === 'conflict'
  )
  assert.equal(calls, 1)
})

test('Gitee getPullChecks reads check runs for the PR head and rolls up state', async () => {
  const adapterCalls: string[] = []
  const fetchImpl2 = (async (url: any) => {
    adapterCalls.push(String(url))
    if (String(url).includes('/pulls/7'))
      return new Response(
        JSON.stringify({ id: 999, number: 7, state: 'open', head: { ref: 'fix', sha: 'abc123' }, base: { ref: 'main', sha: 'b' } }),
        { status: 200 }
      )
    return new Response(
      JSON.stringify({
        total_count: 2,
        check_runs: [
          { id: 1, name: 'ci', status: 'completed', conclusion: 'success' },
          { id: 2, name: 'lint', status: 'in_progress', conclusion: null }
        ]
      }),
      { status: 200 }
    )
  }) as typeof fetch
  const a2 = createGiteeAdapter({ token: 't', fetchImpl: fetchImpl2 })
  const res = await a2.getPullChecks(ref, 7)
  assert.equal(res.sha, 'abc123')
  assert.equal(res.checks.length, 2)
  assert.equal(res.state, 'pending')
  assert.ok(adapterCalls.some((u) => u.includes('/commits/abc123/check-runs') && u.includes('pull_request_id=999')))
  assert.ok(adapterCalls.every((u) => /[?&]access_token=t(&|$)/.test(u)))
})

test('Gitee review comments filter diff_comment and map new_line/resolved', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({
    body: [
      {
        id: 5,
        body: 'Consider x',
        path: 'src/a.js',
        new_line: 12,
        position: null,
        resolved: false,
        user: { login: 'bob' },
        created_at: '2026-01-01T00:00:00Z'
      }
    ]
  }))
  const adapter = createGiteeAdapter({ token: 't', fetchImpl })
  const page = await adapter.listReviewComments(ref, 7, { page: 1, limit: 100 })
  assert.equal(page.items[0]!.line, 12)
  assert.equal(page.items[0]!.resolved, false)
  assert.match(calls[0]!.url, /comment_type=diff_comment/)
  await adapter.createReviewComment(ref, 7, { body: 'nit', path: 'src/a.js', position: 4 })
  const posted = calls.at(-1)!.body
  assert.equal(posted.path, 'src/a.js')
  assert.equal(posted.position, 4)
})

test('listPulls head filter is applied locally for Gitee (the endpoint has no head parameter)', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({
    body: [
      {
        number: 1,
        title: 'target',
        state: 'open',
        head: { ref: 'feat/26-inbox', sha: 'a' },
        base: { ref: 'main', sha: 'b' },
        html_url: 'https://gitee.com/a/b/pulls/1'
      },
      {
        number: 2,
        title: 'other',
        state: 'open',
        head: { ref: 'other', sha: 'c' },
        base: { ref: 'main', sha: 'b' },
        html_url: 'https://gitee.com/a/b/pulls/2'
      }
    ]
  }))
  const adapter = createGiteeAdapter({ token: 't', fetchImpl })
  const page = await adapter.listPulls(
    { platform: 'gitee', host: 'gitee.com', path: 'a/b', id: 'a/b' },
    { state: 'all', limit: 50, head: 'feat/26-inbox' }
  )
  assert.equal(page.items.length, 1)
  assert.equal(page.items[0]!.number, 1)
  assert.equal(new URL(calls[0]!.url).searchParams.has('head'), false)
})
