import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGongfengAdapter, gongfengFileDiff, rollupChecks } from '../../src/host/platforms/gongfeng.ts'

const ref = { platform: 'gongfeng', host: 'git.woa.com', path: 'team/repo', id: 'team/repo' }
const PID = 'team%2Frepo'

type Calls = { url: string; method: string; headers: Record<string, string>; body: any }[]

function mockFetch(handler: (url: string, method: string, init: any) => { status?: number; body: any } | undefined) {
  const calls: Calls = []
  const fetchImpl = (async (url: any, init: any = {}) => {
    const method = init.method ?? 'GET'
    calls.push({ url: String(url), method, headers: init.headers ?? {}, body: init.body ? JSON.parse(init.body) : undefined })
    const result = handler(String(url), method, init)
    if (!result) throw new Error('unexpected ' + method + ' ' + url)
    return new Response(JSON.stringify(result.body), { status: result.status ?? 200, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
  return { fetchImpl, calls }
}

const issue3 = {
  id: 301,
  iid: 3,
  project_id: 4559,
  title: 'Fix bug',
  description: 'details',
  state: 'opened',
  labels: ['bug'],
  assignees: [{ username: 'alice', name: 'Alice' }],
  author: { username: 'bob' },
  milestone: { id: 1103, iid: 1, title: 'M1', state: 'active' },
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-02T00:00:00Z',
  web_url: 'https://git.woa.com/team/repo/issues/3'
}
const mr12 = {
  id: 9015,
  iid: 12,
  project_id: 4559,
  title: 'Feature',
  description: 'mr body',
  state: 'opened',
  source_branch: 'feat/x',
  target_branch: 'main',
  sha: 'headsha',
  work_in_progress: false,
  author: { username: 'bob' },
  created_at: '2026-01-03T00:00:00Z',
  updated_at: '2026-01-04T00:00:00Z',
  web_url: 'https://git.woa.com/team/repo/merge_requests/12'
}

test('auth header PRIVATE-TOKEN and project list mapping', async () => {
  const { fetchImpl, calls } = mockFetch((url) => {
    if (url === 'https://git.woa.com/api/v3/projects?page=1&per_page=20&search=repo')
      return {
        body: [
          {
            id: 4559,
            path_with_namespace: 'team/repo',
            web_url: 'https://git.woa.com/team/repo',
            default_branch: 'main',
            visibility_level: 0,
            description: 'd'
          }
        ]
      }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 'secret-token', fetchImpl })
  const page = await adapter.listProjects({ page: 1, limit: 20, search: 'repo' })
  assert.equal(calls[0]!.headers['PRIVATE-TOKEN'], 'secret-token')
  assert.equal(calls[0]!.headers.Authorization, undefined)
  assert.equal(page.items.length, 1)
  assert.equal(page.items[0]!.id, '4559')
  assert.equal(page.items[0]!.path, 'team/repo')
  assert.equal(page.items[0]!.private, true)
})

test('verifyAuth uses GET /user and maps username', async () => {
  const { fetchImpl, calls } = mockFetch((url) =>
    url === 'https://git.woa.com/api/v3/user' ? { body: { username: 'alice', name: 'Alice' } } : undefined
  )
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const user = await adapter.verifyAuth()
  assert.deepEqual(user, { login: 'alice', name: 'Alice', host: 'git.woa.com' })
  assert.equal(calls[0]!.headers['PRIVATE-TOKEN'], 't')
})

test('missing token throws unauthorized', () => {
  assert.throws(
    () => createGongfengAdapter({ token: '' }),
    (error: any) => error.code === 'unauthorized'
  )
})

test('listIssues maps iid as number and id as stable id, translates state', async () => {
  const { fetchImpl, calls } = mockFetch((url) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/issues?')) return { body: [issue3] }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const page = await adapter.listIssues(ref, { state: 'open', labels: 'bug', limit: 10, page: 2 })
  assert.equal(page.items.length, 1)
  const item = page.items[0]!
  assert.equal(item.number, 3)
  assert.equal(item.id, '301')
  assert.equal(item.state, 'open')
  assert.equal(item.body, 'details')
  assert.equal(item.author!.login, 'bob')
  assert.equal(item.milestone!.number, 1)
  const u = new URL(calls[0]!.url)
  assert.equal(u.searchParams.get('state'), 'opened')
  assert.equal(u.searchParams.get('labels'), 'bug')
  assert.equal(u.searchParams.get('per_page'), '10')
  assert.equal(u.searchParams.get('page'), '2')
})

test('getIssue resolves iid to global id via list?iid=', async () => {
  const { fetchImpl, calls } = mockFetch((url) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/issues?')) return { body: [issue3] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/issues/301') return { body: issue3 }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const issue = await adapter.getIssue(ref, 3)
  assert.equal(issue.id, '301')
  assert.equal(issue.number, 3)
  assert.equal(new URL(calls[0]!.url).searchParams.get('iid'), '3')
  assert.equal(calls[1]!.url, 'https://git.woa.com/api/v3/projects/' + PID + '/issues/301')
  // second lookup reuses the adapter-local iid->id cache
  await adapter.getIssue(ref, 3)
  assert.equal(calls.length, 3)
})

test('getIssue unknown iid throws not_found', async () => {
  const { fetchImpl } = mockFetch((url) =>
    url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/issues?') ? { body: [] } : undefined
  )
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  await assert.rejects(
    () => adapter.getIssue(ref, 99),
    (error: any) => error.code === 'not_found'
  )
})

test('createIssue sends description, comma labels, assignee_ids and milestone_id resolved from iid', async () => {
  const { fetchImpl, calls } = mockFetch((url, method) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/milestones?'))
      return { body: [{ id: 1103, iid: 1, title: 'M1', state: 'active' }] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/issues' && method === 'POST')
      return { status: 201, body: { id: 400, iid: 4, title: 'New', description: 'desc', state: 'opened', labels: ['bug'], web_url: 'u' } }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const created = await adapter.createIssue(ref, {
    title: 'New',
    body: 'desc',
    labels: ['bug', 'p1'],
    assignees: ['alice', 'bob'],
    milestone: 1
  })
  assert.equal(created.number, 4)
  assert.equal(created.id, '400')
  const post = calls.find((c) => c.method === 'POST')!
  assert.deepEqual(post.body, { title: 'New', description: 'desc', labels: 'bug,p1', assignee_ids: 'alice,bob', milestone_id: 1103 })
})

test('updateIssue uses PUT with state_event and comma labels', async () => {
  const { fetchImpl, calls } = mockFetch((url, method) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/issues?')) return { body: [issue3] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/issues/301' && method === 'PUT')
      return { body: { ...issue3, title: 'Renamed', state: 'closed' } }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const updated = await adapter.updateIssue(ref, 3, { title: 'Renamed', state: 'closed', labels: ['bug', 'p1'] })
  assert.equal(updated.title, 'Renamed')
  assert.equal(updated.state, 'closed')
  const put = calls.find((c) => c.method === 'PUT')!
  assert.deepEqual(put.body, { title: 'Renamed', state_event: 'close', labels: 'bug,p1' })
})

test('commentOnIssue posts {note} and listIssueComments filters system notes', async () => {
  const { fetchImpl, calls } = mockFetch((url, method) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/issues?')) return { body: [issue3] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/issues/301/notes' && method === 'POST')
      return { status: 201, body: { id: 25546, body: 'look', author: { username: 'alice' }, created_at: '2026-01-05T00:00:00Z' } }
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/issues/301/notes?') && method === 'GET')
      return {
        body: [
          { id: 1, body: 'user note', author: { username: 'alice' }, created_at: '2026-01-05T00:00:00Z', system: false },
          { id: 2, body: 'changed', author: { username: 'bob' }, system: true }
        ]
      }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const res = await adapter.commentOnIssue(ref, 3, 'look')
  assert.equal(res.id, '25546')
  const post = calls.find((c) => c.method === 'POST')!
  assert.deepEqual(post.body, { note: 'look' })
  const comments = await adapter.listIssueComments(ref, 3)
  assert.equal(comments.items.length, 1)
  assert.equal(comments.items[0]!.body, 'user note')
  assert.equal(comments.items[0]!.author!.login, 'alice')
})

test('listMilestones translates state and createMilestone sends due_date', async () => {
  const { fetchImpl, calls } = mockFetch((url, method) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/milestones?'))
      return { body: [{ id: 1125, iid: 3, title: 'M3', description: 'd', state: 'active', due_date: '2026-12-31T00:00:00Z' }] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/milestones' && method === 'POST')
      return { status: 201, body: { id: 1126, iid: 4, title: 'M4', state: 'active', due_date: '2026-12-31T00:00:00Z' } }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const list = await adapter.listMilestones(ref, { state: 'open' })
  assert.equal(list.length, 1)
  assert.equal(list[0]!.number, 3)
  assert.equal(list[0]!.id, '1125')
  assert.equal(new URL(calls[0]!.url).searchParams.get('state'), 'active')
  const created = await adapter.createMilestone(ref, { title: 'M4', dueOn: '2026-12-31T00:00:00Z', description: 'd' })
  assert.equal(created.number, 4)
  const post = calls.find((c) => c.method === 'POST')!
  assert.deepEqual(post.body, { title: 'M4', description: 'd', due_date: '2026-12-31T00:00:00Z' })
})

test('updateMilestone resolves iid to id and sends state_event', async () => {
  const { fetchImpl, calls } = mockFetch((url, method) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/milestones?'))
      return { body: [{ id: 1125, iid: 3, title: 'M3', state: 'active' }] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/milestones/1125' && method === 'PUT')
      return { body: { id: 1125, iid: 3, title: 'M3x', state: 'closed' } }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const updated = await adapter.updateMilestone(ref, 3, { title: 'M3x', state: 'closed' })
  assert.equal(updated.state, 'closed')
  const put = calls.find((c) => c.method === 'PUT')!
  assert.deepEqual(put.body, { title: 'M3x', state_event: 'close' })
})

test('listPulls maps numbers, id, branches and state', async () => {
  const { fetchImpl, calls } = mockFetch((url) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/merge_requests?'))
      return { body: [mr12, { ...mr12, id: 9016, iid: 13, source_branch: 'other', state: 'merged' }] }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const page = await adapter.listPulls(ref, { state: 'open', limit: 20 })
  assert.equal(page.items.length, 2)
  assert.equal(page.items[0]!.number, 12)
  assert.equal(page.items[0]!.id, '9015')
  assert.equal(page.items[0]!.head.ref, 'feat/x')
  assert.equal(page.items[0]!.base.ref, 'main')
  assert.equal(page.items[1]!.state, 'merged')
  assert.equal(new URL(calls[0]!.url).searchParams.get('state'), 'opened')
  // local head filter
  const filtered = await adapter.listPulls(ref, { head: 'team:other' })
  assert.equal(filtered.items.length, 1)
  assert.equal(filtered.items[0]!.number, 13)
})

test('getPull resolves iid to global id and reports display number iid', async () => {
  const { fetchImpl, calls } = mockFetch((url) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/merge_requests?')) return { body: [mr12] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015') return { body: mr12 }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const pull = await adapter.getPull(ref, 12)
  assert.equal(pull.number, 12)
  assert.equal(pull.id, '9015')
  assert.equal(pull.isDraft, false)
  assert.equal(pull.head.sha, 'headsha')
  assert.equal(new URL(calls[0]!.url).searchParams.get('iid'), '12')
  assert.equal(calls[1]!.url, 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015')
})

test('getPullDiff builds unified diff from changes files[]', async () => {
  const { fetchImpl, calls } = mockFetch((url) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/merge_requests?')) return { body: [mr12] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015') return { body: mr12 }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015/changes')
      return {
        body: {
          ...mr12,
          files: [
            {
              old_path: 'a.ts',
              new_path: 'a.ts',
              diff: '@@ -1 +1 @@\n-old\n+new',
              new_file: false,
              renamed_file: false,
              deleted_file: false
            },
            {
              old_path: '/dev/null',
              new_path: 'b.ts',
              diff: '@@ -0,0 +1 @@\n+hi',
              new_file: true,
              renamed_file: false,
              deleted_file: false
            }
          ]
        }
      }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const diff = await adapter.getPullDiff(ref, 12)
  assert.equal(diff.baseSha, '')
  assert.equal(diff.headSha, 'headsha')
  assert.match(diff.patch, /diff --git a\/a\.ts b\/a\.ts\n--- a\/a\.ts\n\+\+\+ b\/a\.ts\n@@ -1 \+1 @@/)
  assert.match(diff.patch, /diff --git a\/\/dev\/null b\/b\.ts\nnew file mode 100644\n--- \/dev\/null\n\+\+\+ b\/b\.ts/)
  assert.ok(calls.some((c) => c.url.endsWith('/merge_request/9015/changes')))
  assert.match(gongfengFileDiff({ old_path: 'x', new_path: 'y', renamed_file: true, diff: '@@' }), /rename from x\nrename to y/)
  assert.match(gongfengFileDiff({ old_path: 'x', new_path: 'x', is_too_large: true }), /omitted by Gongfeng/)
})

test('getPullChecks maps commit statuses and rolls up state', async () => {
  const { fetchImpl, calls } = mockFetch((url) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/merge_requests?')) return { body: [mr12] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015') return { body: mr12 }
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/commits/headsha/status'))
      return {
        body: {
          state: 'pending',
          statuses: [
            { id: 21, state: 'success', context: 'build', target_url: 'https://ci/1', description: 'ok' },
            { id: 22, state: 'pending', context: 'test', target_url: 'https://ci/2' }
          ]
        }
      }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const checks = await adapter.getPullChecks(ref, 12)
  assert.equal(checks.sha, 'headsha')
  assert.equal(checks.checks.length, 2)
  assert.equal(checks.checks[0]!.name, 'build')
  assert.equal(checks.checks[0]!.conclusion, 'success')
  assert.equal(checks.checks[1]!.conclusion, 'pending')
  assert.equal(checks.state, 'pending')
  assert.equal(checks.satisfied, false)
  assert.equal(checks.requiredKnown, false)
  assert.ok(calls.some((c) => c.url.includes('/commits/headsha/status')))
  assert.equal(rollupChecks(checks.checks), 'pending')
})

test('submitReview maps verdict to reviewer_event and summary body', async () => {
  const { fetchImpl, calls } = mockFetch((url, method) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/merge_requests?')) return { body: [mr12] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015') return { body: mr12 }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015/reviewer/summary' && method === 'PUT')
      return { body: { id: 351, state: 'approving' } }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const result = await adapter.submitReview(ref, 12, 'approve', { body: 'LGTM' })
  assert.equal(result.id, '351')
  assert.equal(result.state, 'approving')
  assert.deepEqual(calls.at(-1)!.body, { reviewer_event: 'approve', summary: 'LGTM' })
  await adapter.submitReview(ref, 12, 'request_changes', 'fix')
  assert.deepEqual(calls.at(-1)!.body, { reviewer_event: 'require_change', summary: 'fix' })
  await adapter.submitReview(ref, 12, 'deny', '')
  assert.deepEqual(calls.at(-1)!.body, { reviewer_event: 'deny', summary: '' })
  await adapter.submitReview(ref, 12, 'comment', { body: 'note' })
  assert.deepEqual(calls.at(-1)!.body, { reviewer_event: 'comment', summary: 'note' })
  await assert.rejects(
    () => adapter.submitReview(ref, 12, 'nope'),
    (error: any) => error.code === 'invalid'
  )
  assert.deepEqual(adapter.capabilities.reviewVerdicts, ['approve', 'request_changes', 'deny', 'comment'])
})

test('mergePull checks expected head sha and reports branchDeleted:null with warning', async () => {
  let mrCalls = 0
  const { fetchImpl, calls } = mockFetch((url, method) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/merge_requests?')) return { body: [mr12] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015') return { body: mr12 }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015/merge' && method === 'PUT') {
      mrCalls++
      return { body: { ...mr12, state: 'merged' } }
    }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  await assert.rejects(
    () => adapter.mergePull(ref, 12, { method: 'squash', expectedHeadSha: 'headsha' }),
    (error: any) => error.code === 'unsupported'
  )
  await assert.rejects(
    () => adapter.mergePull(ref, 12, { expectedHeadSha: 'stale' }),
    (error: any) => error.code === 'conflict'
  )
  assert.equal(mrCalls, 0)
  const res = await adapter.mergePull(ref, 12, { expectedHeadSha: 'headsha', deleteBranch: true })
  assert.equal(res.merged, true)
  assert.equal(res.branchDeleted, null)
  assert.match(res.warning ?? '', /does not delete source branches/)
  assert.equal(mrCalls, 1)
  const merge = calls.find((c) => c.url.endsWith('/merge'))!
  assert.equal(merge.method, 'PUT')
  assert.equal(merge.body, undefined)
})

test('mergePull fail-closed when MR head sha cannot be resolved', async () => {
  const noSha = { ...mr12, sha: undefined }
  const { fetchImpl } = mockFetch((url) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/merge_requests?')) return { body: [noSha] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015') return { body: noSha }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  await assert.rejects(
    () => adapter.mergePull(ref, 12, { expectedHeadSha: 'headsha' }),
    (error: any) => error.code === 'conflict'
  )
})

test('closePull and reopenPull use state_event on the singular merge_request endpoint', async () => {
  let state = 'opened'
  const { fetchImpl, calls } = mockFetch((url, method) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/merge_requests?')) return { body: [{ ...mr12, state }] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015' && method === 'GET')
      return { body: { ...mr12, state } }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015' && method === 'PUT') {
      const body = calls.at(-1)!.body
      state = body.state_event === 'close' ? 'closed' : 'opened'
      return { body: { ...mr12, state } }
    }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const closed = await adapter.closePull(ref, 12)
  assert.equal(closed.state, 'closed')
  assert.deepEqual(calls.filter((c) => c.method === 'PUT')[0]!.body, { state_event: 'close' })
  const reopened = await adapter.reopenPull(ref, 12)
  assert.equal(reopened.state, 'open')
  assert.deepEqual(calls.filter((c) => c.method === 'PUT')[1]!.body, { state_event: 'reopen' })
})

test('commentOnPull posts {note} and listPullComments maps comments', async () => {
  const { fetchImpl, calls } = mockFetch((url, method) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/merge_requests?')) return { body: [mr12] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015/comments' && method === 'POST')
      return { status: 201, body: { id: 3564, body: 'nice', author: { username: 'alice' }, created_at: '2026-01-05T00:00:00Z' } }
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015/comments?') && method === 'GET')
      return { body: [{ id: 3564, body: 'nice', author: { username: 'alice' }, created_at: '2026-01-05T00:00:00Z', system: false }] }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const res = await adapter.commentOnPull(ref, 12, 'nice')
  assert.equal(res.id, '3564')
  assert.deepEqual(calls.find((c) => c.method === 'POST')!.body, { note: 'nice' })
  const page = await adapter.listPullComments(ref, 12)
  assert.equal(page.items.length, 1)
  assert.equal(page.items[0]!.body, 'nice')
})

test('review comments are declared unsupported and throw unsupported', async () => {
  const adapter = createGongfengAdapter({
    token: 't',
    fetchImpl: (async () => {
      throw new Error('no fetch expected')
    }) as typeof fetch
  })
  assert.equal(adapter.capabilities.pulls.reviewComments, false)
  assert.equal(adapter.capabilities.pulls.reviewComment, false)
  await assert.rejects(
    () => adapter.listReviewComments(ref, 12),
    (error: any) => error.code === 'unsupported'
  )
  await assert.rejects(
    () => adapter.createReviewComment(ref, 12, { body: 'x', path: 'a.ts', line: 1 }),
    (error: any) => error.code === 'unsupported'
  )
})

test('getPullReadiness summarizes via core readiness with checks and review', async () => {
  const { fetchImpl } = mockFetch((url) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/merge_requests?')) return { body: [mr12] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015') return { body: mr12 }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015/review')
      return { body: { id: 351, state: 'approving', updated_at: '2026-01-06T00:00:00Z', author: { username: 'alice' } } }
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/commits/headsha/status'))
      return { body: { state: 'success', statuses: [{ id: 21, state: 'success', context: 'build' }] } }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const readiness = await adapter.getPullReadiness(ref, 12)
  assert.equal(typeof readiness.ready, 'boolean')
  assert.equal(readiness.checks!.state, 'success')
  assert.equal(readiness.checks!.sha, 'headsha')
  assert.ok(readiness.warnings.includes('mergeable-unknown'))
  assert.ok(readiness.warnings.includes('review-decision-unknown'))
  assert.equal(readiness.reviews.total, 1)
})

test('listReviews is implemented and maps reviewers[] into Review entries', async () => {
  const { fetchImpl, calls } = mockFetch((url) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/merge_requests?')) return { body: [mr12] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015/review')
      return {
        body: {
          id: 351,
          state: 'approving',
          reviewers: [
            { id: 11323, username: 'alice', name: 'Alice', review_state: 'approved' },
            { id: 11324, username: 'bob', review_state: 'denying' },
            { id: 11325, username: 'carol', review_state: 'reviewing' }
          ]
        }
      }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  assert.equal(typeof adapter.listReviews, 'function')
  const page = await adapter.listReviews!(ref, 12, { page: 1, limit: 30 })
  assert.equal(page.items.length, 3)
  assert.equal(page.items[0]!.author!.login, 'alice')
  assert.equal(page.items[0]!.state, 'APPROVED')
  assert.equal(page.items[1]!.state, 'CHANGES_REQUESTED')
  assert.ok(calls.some((c) => c.url.endsWith('/merge_request/9015/review')))
})

test('custom apiBase is honoured and default host derived from it', async () => {
  const { fetchImpl, calls } = mockFetch((url) =>
    url === 'https://git.code.tencent.com/api/v3/user' ? { body: { username: 'u' } } : undefined
  )
  const adapter = createGongfengAdapter({ token: 't', apiBase: 'https://git.code.tencent.com/api/v3/', fetchImpl })
  const user = await adapter.verifyAuth()
  assert.equal(user.host, 'git.code.tencent.com')
  assert.equal(calls[0]!.url, 'https://git.code.tencent.com/api/v3/user')
})

test('nested group paths: API uses encoded path, links stay readable, head comes from source_commit', async () => {
  const nested = 'gTenpayLctTeam/customer-service/fullm-biz/fullm-data-access'
  const nestedRef = { platform: 'gongfeng', host: 'git.woa.com', path: nested, id: nested }
  const encoded = encodeURIComponent(nested)
  const { sha: _sha, ...mrWithoutSha } = mr12
  const rawMr = {
    ...mrWithoutSha,
    iid: 4,
    web_url: undefined,
    source_commit: 'nestedhead',
    source_branch: 'feature/x',
    target_branch: 'master'
  }
  const { fetchImpl, calls } = mockFetch((url) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + encoded + '/merge_requests?')) return { body: [rawMr] }
    if (url === 'https://git.woa.com/api/v3/projects/' + encoded + '/merge_request/9015') return { body: rawMr }
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + encoded + '/commits/nestedhead/status'))
      return { body: { state: 'pending', statuses: [{ id: 1, state: 'success', context: 'build' }] } }
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + encoded + '/issues?')) return { body: [{ ...issue3, web_url: undefined }] }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const page = await adapter.listPulls(nestedRef)
  assert.equal(page.items.length, 1)
  // API request path is encoded, but a human-facing link must not show %2F.
  assert.ok(calls[0]!.url.includes('/projects/' + encoded + '/merge_requests?'))
  assert.equal(page.items[0]!.webUrl, 'git.woa.com/' + nested + '/merge_requests/4')
  const pull = await adapter.getPull(nestedRef, 4)
  assert.equal(pull.head.sha, 'nestedhead')
  assert.equal(pull.webUrl, 'git.woa.com/' + nested + '/merge_requests/4')
  const checks = await adapter.getPullChecks(nestedRef, 4)
  assert.equal(checks.sha, 'nestedhead')
  assert.ok(calls.some((c) => c.url.includes('/projects/' + encoded + '/commits/nestedhead/status')))
  const issues = await adapter.listIssues(nestedRef)
  assert.equal(issues.items[0]!.webUrl, 'git.woa.com/' + nested + '/issues/3')
})

test('getPullChecks reports no checks when Gongfeng answers 404 commit check data not found', async () => {
  const { fetchImpl } = mockFetch((url) => {
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/merge_requests?')) return { body: [mr12] }
    if (url === 'https://git.woa.com/api/v3/projects/' + PID + '/merge_request/9015') return { body: mr12 }
    if (url.startsWith('https://git.woa.com/api/v3/projects/' + PID + '/commits/headsha/status'))
      return { status: 404, body: { message: '404 commit check data not found' } }
    return undefined
  })
  const adapter = createGongfengAdapter({ token: 't', fetchImpl })
  const checks = await adapter.getPullChecks(ref, 12)
  assert.equal(checks.sha, 'headsha')
  assert.equal(checks.state, 'none')
  assert.deepEqual(checks.checks, [])
  assert.equal(checks.satisfied, false)
  // Readiness then reports an advisory checks-none blocker instead of checks-missing.
  const readiness = await adapter.getPullReadiness(ref, 12)
  assert.ok(readiness.blockers.includes('checks-none'))
  assert.ok(!readiness.blockers.includes('checks-missing'))
})
