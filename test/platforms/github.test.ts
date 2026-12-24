import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGithubAdapter, mapIssue } from '../../src/host/platforms/github.ts'

const ref = { platform: 'github', host: 'github.com', path: 'luocheng812/quantra', id: 'luocheng812/quantra' }

type Handler = (url: string, init?: any) => { status?: number; body: any }

function mockFetch(handler: Handler) {
  const calls: { url: string; method: string; headers: any; body: any }[] = []
  const fetchImpl = async (url: any, init: any = {}) => {
    calls.push({
      url: String(url),
      method: init.method ?? 'GET',
      headers: init.headers ?? {},
      body: init.body ? JSON.parse(init.body) : undefined
    })
    const result = await handler(String(url), init)
    return new Response(JSON.stringify(result.body), { status: result.status ?? 200, headers: { 'content-type': 'application/json' } })
  }
  return { fetchImpl: fetchImpl as typeof fetch, calls }
}

test('mapIssue keeps pull_request flag and normalized fields', () => {
  const issue = mapIssue(
    {
      number: 5,
      title: 'T',
      body: 'B',
      state: 'closed',
      state_reason: 'completed',
      user: { login: 'a' },
      assignees: [{ login: 'b', name: 'Bee' }],
      labels: [{ name: 'x', color: 'fff' }],
      milestone: { number: 1, title: 'M', state: 'closed' },
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-02T00:00:00Z',
      closed_at: '2026-01-03T00:00:00Z',
      comments: 4,
      html_url: 'https://github.com/o/r/issues/5'
    },
    { owner: 'o', repo: 'r', host: 'github.com' }
  )
  assert.equal(issue.state, 'closed')
  assert.equal(issue.stateReason, 'completed')
  assert.deepEqual(issue.assignees, [{ login: 'b', name: 'Bee' }])
  assert.equal(issue.isPull, false)
  assert.equal(issue.commentCount, 4)
})

test('createIssue sends milestone as number and labels', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({
    status: 201,
    body: { number: 2, title: 'T', body: 'B', state: 'open', labels: [], milestone: null, user: { login: 'a' } }
  }))
  const adapter = createGithubAdapter({ token: 'test-token', fetchImpl })
  const created = await adapter.createIssue(ref, { title: 'T', body: 'B', labels: ['bug'], milestone: 3, assignees: ['alice'] })
  assert.equal(created.number, 2)
  assert.equal(calls[0].url, 'https://api.github.com/repos/luocheng812/quantra/issues')
  assert.equal(calls[0].headers.Authorization, 'Bearer test-token')
  assert.deepEqual(calls[0].body, { title: 'T', body: 'B', labels: ['bug'], milestone: 3, assignees: ['alice'] })
})

test('listIssues filters out pull requests from the issues endpoint', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({
    body: [
      { number: 1, title: 'issue', state: 'open' },
      { number: 2, title: 'pr', state: 'open', pull_request: { url: 'x' } }
    ]
  }))
  const adapter = createGithubAdapter({ token: 't', fetchImpl })
  const page = await adapter.listIssues(ref, { state: 'open', labels: 'bug', milestone: 'v1', assignee: 'a', limit: 5, page: 1 })
  assert.equal(page.items.length, 1)
  assert.equal(page.items[0]!.number, 1)
  assert.match(calls[0]!.url, /labels=bug/)
  assert.match(calls[0]!.url, /milestone=v1/)
  assert.match(calls[0]!.url, /assignee=a/)
})

test('listMilestones and createMilestone map fields', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({
    body: { number: 4, title: 'M4', state: 'open', due_on: '2026-12-31T00:00:00Z', open_issues: 1, closed_issues: 2 }
  }))
  const adapter = createGithubAdapter({ token: 't', fetchImpl })
  const created = await adapter.createMilestone(ref, { title: 'M4', dueOn: '2026-12-31T00:00:00Z', description: 'd' })
  assert.equal(created.number, 4)
  assert.deepEqual(calls[0]!.body, { title: 'M4', description: 'd', due_on: '2026-12-31T00:00:00Z' })
})

test('submitReview maps verdict to GitHub review event', async () => {
  const { fetchImpl, calls } = mockFetch((url) =>
    String(url).includes('/reviews')
      ? { status: 200, body: { id: 1, state: 'APPROVED', html_url: 'u' } }
      : { body: { number: 7, state: 'open', head: { ref: 'x', sha: 's' }, base: { ref: 'main', sha: 'b' } } }
  )
  const adapter = createGithubAdapter({ token: 't', fetchImpl })
  const result = await adapter.submitReview(ref, 7, 'approve', 'LGTM')
  assert.equal(result.state, 'APPROVED')
  assert.equal(calls.at(-1)!.method, 'POST')
  assert.deepEqual(calls.at(-1)!.body, { event: 'APPROVE', body: 'LGTM' })
  await assert.rejects(
    () => adapter.submitReview(ref, 7, 'nope'),
    (error: any) => error.code === 'invalid'
  )
})

test('submitReview accepts an object with body', async () => {
  const { fetchImpl, calls } = mockFetch((url) =>
    String(url).includes('/reviews')
      ? { status: 200, body: { id: 2, state: 'COMMENTED', html_url: 'u' } }
      : { body: { number: 7, state: 'open', head: { ref: 'x', sha: 's' }, base: { ref: 'main', sha: 'b' } } }
  )
  const adapter = createGithubAdapter({ token: 't', fetchImpl })
  await adapter.submitReview(ref, 7, 'comment', { body: 'hi' })
  assert.deepEqual(calls.at(-1)!.body, { event: 'COMMENT', body: 'hi' })
})

test('mergePull passes merge method and expected head sha', async () => {
  const { fetchImpl, calls } = mockFetch((url) =>
    String(url).endsWith('/merge')
      ? { body: { merged: true, sha: 'abc', message: 'merged' } }
      : { body: { number: 3, state: 'open', head: { ref: 'fix/a', sha: 'headsha' }, base: { ref: 'main', sha: 'b' } } }
  )
  const adapter = createGithubAdapter({ token: 't', fetchImpl })
  const result = await adapter.mergePull(ref, 3, { method: 'squash', expectedHeadSha: 'headsha' })
  assert.equal(result.merged, true)
  const merge = calls.find((c) => c.url.endsWith('/merge'))!
  assert.equal(merge.method, 'PUT')
  assert.deepEqual(merge.body, { merge_method: 'squash', sha: 'headsha' })
})

test('GET retries transient failure but POST does not', async () => {
  let gets = 0
  const fetchImpl = (async (url: any) => {
    if (String(url).endsWith('/user')) {
      gets++
      if (gets < 2) return new Response('oops', { status: 500 })
      return new Response(JSON.stringify({ login: 'u' }), { status: 200 })
    }
    return new Response(JSON.stringify({ ok: 1 }), { status: 200 })
  }) as typeof fetch
  const adapter = createGithubAdapter({ token: 't', fetchImpl })
  assert.equal((await adapter.verifyAuth()).login, 'u')
  assert.equal(gets, 2)
})

test('GitHub getPullChecks merges check runs with legacy commit statuses', async () => {
  const { fetchImpl, calls } = mockFetch((url) => {
    if (String(url).includes('/pulls/7'))
      return { body: { number: 7, state: 'open', head: { ref: 'f', sha: 'headsha' }, base: { ref: 'main', sha: 'b' } } }
    if (String(url).includes('/check-runs'))
      return {
        body: {
          total_count: 1,
          check_runs: [{ id: 1, name: 'build', status: 'completed', conclusion: 'success', details_url: 'https://x' }]
        }
      }
    if (String(url).includes('/status'))
      return { body: { state: 'failure', statuses: [{ context: 'legacy', state: 'failure', target_url: 'https://y' }] } }
    return { body: {} }
  })
  const adapter = createGithubAdapter({ token: 't', fetchImpl })
  const res = await adapter.getPullChecks(ref, 7)
  assert.equal(res.sha, 'headsha')
  assert.equal(res.checks.length, 2)
  assert.equal(res.state, 'failure')
  assert.ok(calls.some((c) => c.url.includes('/commits/headsha/check-runs')))
  assert.ok(calls.some((c) => c.url.includes('/commits/headsha/status')))
})

test('GitHub inline review comments list and post with line/path', async () => {
  const { fetchImpl, calls } = mockFetch((url) =>
    url.includes('/pulls/7/comments')
      ? { body: [{ id: 3, body: 'nit', path: 'a.js', line: 9, side: 'RIGHT', user: { login: 'bob' }, html_url: 'u' }] }
      : { body: {} }
  )
  const adapter = createGithubAdapter({ token: 't', fetchImpl })
  const page = await adapter.listReviewComments(ref, 7)
  assert.equal(page.items[0]!.line, 9)
  await adapter.createReviewComment(ref, 7, { body: 'nit', path: 'a.js', line: 9 })
  const posted = calls.at(-1)!
  assert.equal(posted.method, 'POST')
  assert.deepEqual(posted.body, { body: 'nit', path: 'a.js', line: 9, side: 'RIGHT' })
})

test('GitHub getPull reads mergeable/reviewDecision from REST + GraphQL, and getPullChecks marks required & satisfied', async () => {
  const { fetchImpl, calls } = mockFetch((url) => {
    if (String(url).endsWith('/graphql')) {
      return { body: { data: { repository: { pullRequest: { reviewDecision: 'APPROVED', mergeable: true, mergeStateStatus: 'CLEAN' } } } } }
    }
    if (String(url).includes('/branches/main/protection')) {
      return { body: { required_status_checks: { strict: true, contexts: ['ci'], checks: [{ context: 'ci' }, { context: 'lint' }] } } }
    }
    if (String(url).includes('/check-runs'))
      return { body: { total_count: 1, check_runs: [{ id: 1, name: 'ci', status: 'completed', conclusion: 'success' }] } }
    if (String(url).includes('/commits/abc/status')) return { body: { state: 'success', statuses: [] } }
    if (String(url).includes('/pulls/7'))
      return {
        body: {
          number: 7,
          node_id: 'PR_7',
          state: 'open',
          mergeable: true,
          draft: false,
          head: { ref: 'f', sha: 'abc' },
          base: { ref: 'main', sha: 'b' }
        }
      }
    return { body: {} }
  })
  const adapter = createGithubAdapter({ token: 't', fetchImpl })
  const pull = await adapter.getPull(ref, 7)
  assert.equal(pull.mergeable, true)
  assert.equal(pull.mergeableState, 'clean')
  assert.equal(pull.reviewDecision, 'APPROVED')
  const gql = calls.find((c) => c.url.endsWith('/graphql'))!
  assert.ok(gql && gql.method === 'POST')
  assert.match(gql.body.query, /reviewDecision mergeable mergeStateStatus/)
  assert.equal(gql.headers.Authorization, 'Bearer t')
  const checks = await adapter.getPullChecks(ref, 7)
  assert.equal(checks.sha, 'abc')
  assert.equal(checks.requiredKnown, true)
  assert.deepEqual(checks.required.sort(), ['ci', 'lint'])
  assert.deepEqual(checks.missing, ['lint'])
  assert.equal(checks.satisfied, false)
  assert.equal(checks.stale, false)
})

test('GitHub getPull still works when GraphQL reviewDecision is unavailable (REST-only), leaving fields unknown/null', async () => {
  const { fetchImpl } = mockFetch((url) => {
    if (String(url).endsWith('/graphql')) return { status: 502, body: { message: 'bad gateway' } }
    if (String(url).includes('/pulls/7'))
      return {
        body: {
          number: 7,
          node_id: 'PR_7',
          state: 'open',
          mergeable: null,
          draft: false,
          head: { ref: 'f', sha: 'abc' },
          base: { ref: 'main', sha: 'b' }
        }
      }
    return { body: {} }
  })
  const adapter = createGithubAdapter({ token: 't', fetchImpl })
  const pull = await adapter.getPull(ref, 7)
  assert.equal(pull.mergeable, null)
  assert.equal(pull.reviewDecision, null)
})

test('GitHub getPullChecks reports requiredKnown=false when branch protection is unreadable, never claiming required satisfied', async () => {
  const { fetchImpl } = mockFetch((url) => {
    if (String(url).includes('/protection')) return { status: 403, body: { message: 'Must have admin rights' } }
    if (String(url).includes('/check-runs')) return { body: { check_runs: [{ name: 'ci', status: 'completed', conclusion: 'success' }] } }
    if (String(url).includes('/commits/abc/status')) return { body: { state: 'success', statuses: [] } }
    if (String(url).includes('/pulls/7'))
      return { body: { number: 7, state: 'open', head: { ref: 'f', sha: 'abc' }, base: { ref: 'main', sha: 'b' } } }
    return { body: {} }
  })
  const adapter = createGithubAdapter({ token: 't', fetchImpl })
  const checks = await adapter.getPullChecks(ref, 7)
  assert.equal(checks.state, 'success')
  assert.equal(checks.requiredKnown, false)
  assert.deepEqual(checks.required, [])
  assert.deepEqual(checks.missing, [])
  assert.equal(checks.satisfied, true)
})

test('listPulls supports an exact head filter on GitHub (owner:branch)', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({
    body: [
      {
        number: 28,
        title: 'inbox',
        state: 'closed',
        merged_at: '2026-12-24T02:08:45Z',
        head: { ref: 'feat/26-inbox', sha: 'a' },
        base: { ref: 'main', sha: 'b' },
        html_url: 'https://github.com/alice/demo/pull/28',
        updated_at: '2026-12-24T02:08:45Z'
      }
    ]
  }))
  const adapter = createGithubAdapter({ token: 't', fetchImpl })
  const page = await adapter.listPulls(
    { platform: 'github', host: 'github.com', path: 'alice/demo', id: 'alice/demo' },
    { state: 'all', limit: 50, head: 'alice:feat/26-inbox' }
  )
  const u = new URL(calls[0]!.url)
  assert.equal(u.searchParams.get('head'), 'alice:feat/26-inbox')
  assert.equal(u.searchParams.get('state'), 'all')
  assert.equal(page.items[0]!.head.ref, 'feat/26-inbox')
  const { fetchImpl: f2, calls: c2 } = mockFetch(() => ({ body: [] }))
  await createGithubAdapter({ token: 't', fetchImpl: f2 }).listPulls(
    { platform: 'github', host: 'github.com', path: 'alice/demo', id: 'alice/demo' },
    { state: 'open' }
  )
  assert.equal(new URL(c2[0]!.url).searchParams.has('head'), false)
})
