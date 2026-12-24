/** Server-side API test suite: adapters, registry, routes (ported from test/api.test.mjs). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGithubAdapter, CAPABILITIES as GITHUB_CAPS } from '../../src/host/platforms/github.ts'
import { createGiteeAdapter, CAPABILITIES as GITEE_CAPS, giteeFileDiff, mapIssue as mapGiteeIssue } from '../../src/host/platforms/gitee.ts'
import { CAPABILITY_MATRIX } from '../../src/host/platforms/registry.ts'
import { createRoutes, splitProject } from '../../src/host/routes/index.ts'
import { pageOf } from '../../src/host/platforms/shared.ts'
import { mockFetch } from '../helpers/server.ts'

const ghRef = { platform: 'github', host: 'github.com', path: 'alice/demo', id: 'alice/demo' }
const geRef = { platform: 'gitee', host: 'gitee.com', path: 'alice/demo', id: 'alice/demo' }

test('GitHub free-text issue search uses Search API with repo/is:issue and total-based paging', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({
    body: { total_count: 61, items: [{ number: 5, title: 'release bug', body: '', state: 'open', labels: [], user: { login: 'a' } }] }
  }))
  const adapter: any = createGithubAdapter({ token: 't', fetchImpl })
  const page = await adapter.listIssues(ghRef, { state: 'open', q: 'release bug', labels: 'bug', page: 2, limit: 25 })
  assert.equal(page.items.length, 1)
  assert.equal(page.page.nextPage, 3)
  assert.equal(page.page.total, 61)
  const u = new URL(calls[0].url)
  assert.equal(u.pathname, '/search/issues')
  assert.match(u.searchParams.get('q') ?? '', /repo:alice\/demo/)
  assert.match(u.searchParams.get('q') ?? '', /is:issue/)
  assert.match(u.searchParams.get('q') ?? '', /is:open/)
  assert.match(u.searchParams.get('q') ?? '', /label:"bug"/)
  assert.equal(u.searchParams.get('page'), '2')
})

test('GitHub plain issue list does not send unsupported q and filters pull requests', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({
    body: [
      { number: 1, title: 'issue', state: 'open' },
      { number: 2, title: 'pr', state: 'open', pull_request: {} }
    ]
  }))
  const adapter: any = createGithubAdapter({ token: 't', fetchImpl })
  const page = await adapter.listIssues(ghRef, { state: 'open', limit: 25, page: 1 })
  assert.equal(page.items.length, 1)
  const u = new URL(calls[0].url)
  assert.equal(u.pathname, '/repos/alice/demo/issues')
  assert.equal(u.searchParams.has('q'), false)
  assert.equal(page.page.nextPage, null)
})

test('GitHub comment listing maps author, body and timestamps', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({
    body: [
      {
        id: 9,
        body: 'hello',
        user: { login: 'bob' },
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-02T00:00:00Z',
        html_url: 'https://github.com/x/y/issues/1#issuecomment-9'
      }
    ]
  }))
  const adapter: any = createGithubAdapter({ token: 't', fetchImpl })
  const page = await adapter.listIssueComments(ghRef, 1, { page: 2, limit: 30 })
  assert.equal(page.items[0].author.login, 'bob')
  assert.equal(page.items[0].body, 'hello')
  assert.equal(page.items[0].createdAt, '2026-01-01T00:00:00.000Z')
  assert.match(calls[0].url, /\/repos\/alice\/demo\/issues\/1\/comments\?per_page=30&page=2/)
  const pr = await adapter.listPullComments(ghRef, 7)
  assert.ok(pr.items.length === 1)
})

test('GitHub createPull posts title/head/base/body/draft and validates required fields', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({
    status: 201,
    body: { number: 12, title: 'New', state: 'open', draft: true, head: { ref: 'feat', sha: 's' }, base: { ref: 'main', sha: 'b' } }
  }))
  const adapter: any = createGithubAdapter({ token: 't', fetchImpl })
  const created = await adapter.createPull(ghRef, { title: 'New', head: 'feat', base: 'main', body: 'Body', draft: true })
  assert.equal(created.number, 12)
  assert.equal(created.isDraft, true)
  assert.equal(calls[0].method, 'POST')
  assert.equal(calls[0].url, 'https://api.github.com/repos/alice/demo/pulls')
  assert.deepEqual(calls[0].body, { title: 'New', head: 'feat', base: 'main', body: 'Body', draft: true })
  await assert.rejects(
    () => adapter.createPull(ghRef, { title: 'x', head: 'a' }),
    (e: any) => e.code === 'invalid'
  )
})

test('GitHub diff goes through the shared HTTP wrapper with headers, retry and error classification', async () => {
  let diffCalls = 0
  const { fetchImpl, calls } = mockFetch((rec) => {
    if (rec.headers.Accept === 'application/vnd.github.v3.diff') {
      diffCalls++
      if (diffCalls === 1) return { status: 500, body: { message: 'boom' } }
      return { text: 'diff --git a/a b/a\n+x' }
    }
    return { body: { number: 4, state: 'open', head: { ref: 'fix', sha: 'h' }, base: { ref: 'main', sha: 'b' } } }
  })
  const adapter: any = createGithubAdapter({ token: 't', fetchImpl })
  const diff = await adapter.getPullDiff(ghRef, 4)
  assert.equal(diff.patch, 'diff --git a/a b/a\n+x')
  assert.equal(diff.headSha, 'h')
  assert.equal(diffCalls, 2, 'GET diff should be retried after a transient 500')
  const diffCall = calls.find((c) => c.headers.Accept === 'application/vnd.github.v3.diff')!
  assert.equal(diffCall.headers.Authorization, 'Bearer t')
  assert.equal(diffCall.headers['X-GitHub-Api-Version'], '2022-11-28')
})

test('GitHub diff failure is classified and retried, then reports unavailable', async () => {
  let diffCalls = 0
  const { fetchImpl } = mockFetch((rec) => {
    if (rec.headers.Accept === 'application/vnd.github.v3.diff') {
      diffCalls++
      return { status: 502, text: 'bad gateway' }
    }
    return { body: { number: 4, state: 'open', head: { sha: 'h' }, base: { sha: 'b' } } }
  })
  const adapter: any = createGithubAdapter({ token: 't', fetchImpl })
  await assert.rejects(
    () => adapter.getPullDiff(ghRef, 4),
    (e: any) => e.code === 'unavailable' && e.httpStatus === 502
  )
  assert.equal(diffCalls, 3)
})

test('GitHub merge enforces expectedHeadSha and head match before merging', async () => {
  let calls = 0
  const adapter: any = createGithubAdapter({
    token: 't',
    fetchImpl: async (_url: any) => {
      calls++
      return new Response(
        JSON.stringify({ number: 3, state: 'open', head: { ref: 'fix/a', sha: 'newsha' }, base: { ref: 'main', sha: 'b' } }),
        { status: 200 }
      )
    }
  })
  await assert.rejects(
    () => adapter.mergePull(ghRef, 3, {}),
    (e: any) => e.code === 'invalid'
  )
  await assert.rejects(
    () => adapter.mergePull(ghRef, 3, { expectedHeadSha: 'oldsha' }),
    (e: any) => e.code === 'conflict'
  )
  assert.equal(calls, 1, 'must not call the merge endpoint after a mismatch')
  await assert.rejects(
    () => adapter.mergePull(ghRef, 3, { expectedHeadSha: 'newsha', method: 'fast-forward' }),
    (e: any) => e.code === 'invalid'
  )
})

test('GitHub merge with deleteBranch deletes the real head ref and reports failures as warnings', async () => {
  const calls: any[] = []
  const fetchImpl = async (url: any, init: any = {}) => {
    const method = init.method ?? 'GET'
    calls.push(method + ' ' + String(url).replace('https://api.github.com', ''))
    if (String(url).includes('/merge'))
      return new Response(JSON.stringify({ merged: true, sha: 'abc', message: 'merged' }), { status: 200 })
    if (method === 'DELETE') return new Response(JSON.stringify({ message: 'Reference does not exist' }), { status: 422 })
    return new Response(
      JSON.stringify({
        number: 3,
        state: 'open',
        head: { ref: 'feat/x', sha: 's', repo: { full_name: 'alice/demo' } },
        base: { ref: 'main', sha: 'b' }
      }),
      {
        status: 200
      }
    )
  }
  const adapter: any = createGithubAdapter({ token: 't', fetchImpl })
  const result = await adapter.mergePull(ghRef, 3, { expectedHeadSha: 's', deleteBranch: true })
  assert.equal(result.merged, true)
  assert.equal(result.branchDeleted, false)
  assert.match(result.warning, /feat\/x/)
  assert.ok(calls.includes('DELETE /repos/alice/demo/git/refs/heads/feat/x'))
})

test('GitHub state gates reject reviews, merges, closes and reopens of the wrong state', async () => {
  const closed = { number: 3, state: 'closed', head: { ref: 'x', sha: 's' }, base: { ref: 'main', sha: 'b' } }
  const merged = {
    number: 3,
    state: 'closed',
    merged: true,
    merged_at: '2026-01-01T00:00:00Z',
    head: { ref: 'x', sha: 's' },
    base: { ref: 'main', sha: 'b' }
  }
  async function adapterFor(pull: any) {
    let wrote = false
    const adapter: any = createGithubAdapter({
      token: 't',
      fetchImpl: async (_url: any, init: any = {}) => {
        if ((init.method ?? 'GET') !== 'GET') wrote = true
        return new Response(JSON.stringify(pull), { status: 200 })
      }
    })
    return { adapter, wrote: () => wrote }
  }
  let x = await adapterFor(closed)
  await assert.rejects(
    () => x.adapter.submitReview(ghRef, 3, 'approve'),
    (e: any) => e.code === 'conflict'
  )
  await assert.rejects(
    () => x.adapter.mergePull(ghRef, 3, { expectedHeadSha: 's' }),
    (e: any) => e.code === 'conflict'
  )
  await assert.rejects(
    () => x.adapter.closePull(ghRef, 3),
    (e: any) => e.code === 'conflict'
  )
  assert.equal(x.wrote(), false)
  x = await adapterFor(merged)
  await assert.rejects(
    () => x.adapter.reopenPull(ghRef, 3),
    (e: any) => e.code === 'conflict'
  )
  assert.equal(x.wrote(), false)
})

test('Gitee createPull targets /pulls and sends title/head/base/body/draft', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({
    status: 201,
    body: { id: 1, number: 4, title: 'New', state: 'open', draft: true, head: { ref: 'feat', sha: 's' }, base: { ref: 'main', sha: 'b' } }
  }))
  const adapter: any = createGiteeAdapter({ token: 't', fetchImpl })
  const created = await adapter.createPull(geRef, { title: 'New', head: 'feat', base: 'main', body: 'Body', draft: true })
  assert.equal(created.number, 4)
  assert.equal(calls[0].method, 'POST')
  assert.match(calls[0].url, /\/repos\/alice\/demo\/pulls\?access_token=/)
  assert.deepEqual(calls[0].body, { title: 'New', head: 'feat', base: 'main', body: 'Body', draft: true })
})

test('Gitee comment listings map both issue and pull conversation comments', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({
    body: [
      {
        id: 3,
        body: 'Gitee comment',
        user: { login: 'li' },
        created_at: '2026-01-02T03:04:05+08:00',
        updated_at: '2026-01-02T03:04:05+08:00',
        html_url: ''
      }
    ]
  }))
  const adapter: any = createGiteeAdapter({ token: 't', fetchImpl })
  const ic = await adapter.listIssueComments(geRef, 'IL00OX', { page: 1, limit: 30 })
  assert.equal(ic.items[0].author.login, 'li')
  assert.equal(ic.items[0].body, 'Gitee comment')
  assert.match(calls[0].url, /\/repos\/alice\/demo\/issues\/IL00OX\/comments\?/)
  const pc = await adapter.listPullComments(geRef, 4, { page: 2, limit: 30 })
  assert.equal(pc.items.length, 1)
  assert.match(calls[1].url, /\/repos\/alice\/demo\/pulls\/4\/comments\?/)
  assert.match(calls[1].url, /page=2/)
})

test('Gitee merge fails closed when the platform omits the head sha', async () => {
  let mergeCalled = false
  const adapter: any = createGiteeAdapter({
    token: 't',
    fetchImpl: async (url: any, _init: any = {}) => {
      if (String(url).includes('/merge')) mergeCalled = true
      return new Response(JSON.stringify({ number: 5, state: 'open', merged_at: null, head: {}, base: { ref: 'main' } }), { status: 200 })
    }
  })
  await assert.rejects(
    () => adapter.mergePull(geRef, 5, { expectedHeadSha: 's' }),
    (e: any) => e.code === 'conflict'
  )
  assert.equal(mergeCalled, false)
})

test('Gitee merge requires expectedHeadSha, validates method and sends prune/close flags', async () => {
  const { fetchImpl, calls } = mockFetch((rec) => {
    if (rec.url.includes('/merge')) return { body: { sha: 'mergeSha', message: 'ok' } }
    return { body: { number: 5, state: 'open', merged_at: null, head: { ref: 'fix', sha: 'cur' }, base: { ref: 'main' } } }
  })
  const adapter: any = createGiteeAdapter({ token: 't', fetchImpl })
  await assert.rejects(
    () => adapter.mergePull(geRef, 5, { expectedHeadSha: 'cur', method: 'octopus' }),
    (e: any) => e.code === 'invalid'
  )
  const result = await adapter.mergePull(geRef, 5, { expectedHeadSha: 'cur', deleteBranch: true, closeRelatedIssue: true })
  assert.equal(result.merged, true)
  const merge = calls.find((c) => c.url.includes('/merge'))!
  assert.equal(merge.method, 'PUT')
  assert.deepEqual(merge.body, { merge_method: 'merge', prune_source_branch: true, close_related_issue: true })
})

test('Gitee diff reconstruction preserves rename, add, delete, binary and truncation markers', async () => {
  const patch = giteeFileDiff({
    filename: 'dir',
    old_path: 'old/name.js',
    new_path: 'new/name.js',
    renamed_file: true,
    patch: { diff: '@@ -1 +1 @@\n-old\n+new' }
  })
  assert.match(
    patch,
    /^diff --git a\/old\/name\.js b\/new\/name\.js\nrename from old\/name\.js\nrename to new\/name\.js\n--- a\/old\/name\.js\n\+\+\+ b\/new\/name\.js\n@@/
  )
  assert.match(
    giteeFileDiff({ filename: 'a.js', new_file: true, patch: { diff: '@@ -0,0 +1 @@\n+hi' } }),
    /new file mode 100644\n--- \/dev\/null\n\+\+\+ b\/a\.js/
  )
  assert.match(
    giteeFileDiff({ filename: 'b.js', deleted_file: true, patch: { diff: '@@ -1 +0,0 @@\n-bye' } }),
    /deleted file mode 100644\n--- a\/b\.js\n\+\+\+ \/dev\/null/
  )
  assert.match(giteeFileDiff({ filename: 'img.png', patch: { too_large: true } }), /Binary or too-large change/)
  assert.match(giteeFileDiff({ filename: 'x.js', patch: { diff: '' } }), /No textual diff returned/)

  const files = Array.from({ length: 100 }, (_, i) => ({ filename: 'f' + i + '.txt', patch: { diff: '@@ -0,0 +1 @@\n+' + i } }))
  const { fetchImpl } = mockFetch((rec) => {
    if (rec.url.includes('/files')) return { body: files }
    if (rec.url.match(/\/pulls\/6(\?|$)/)) return { body: { number: 6, state: 'open', head: { sha: 'h' }, base: { sha: 'b' } } }
    return { body: {} }
  })
  const adapter: any = createGiteeAdapter({ token: 't', fetchImpl })
  const diff = await adapter.getPullDiff(geRef, 6)
  assert.equal(diff.truncated, true)
  assert.equal((diff.patch.match(/^diff --git /gm) || []).length, 100)
  assert.match(diff.patch, /^diff --git a\/f0\.txt b\/f0\.txt/)
})

test('capability matrix is derived from adapter declarations and lists no unimplemented methods', () => {
  const api: any = {
    github: createGithubAdapter({ token: 't', fetchImpl: (async () => new Response('{}')) as unknown as typeof fetch }),
    gitee: createGiteeAdapter({ token: 't', fetchImpl: (async () => new Response('{}')) as unknown as typeof fetch })
  }
  const matrix: any = CAPABILITY_MATRIX
  const methodFor: Record<string, Record<string, string>> = {
    issues: {
      list: 'listIssues',
      detail: 'getIssue',
      create: 'createIssue',
      update: 'updateIssue',
      comment: 'commentOnIssue',
      comments: 'listIssueComments'
    },
    milestones: { list: 'listMilestones', create: 'createMilestone', update: 'updateMilestone', delete: 'deleteMilestone' },
    pulls: {
      list: 'listPulls',
      detail: 'getPull',
      diff: 'getPullDiff',
      create: 'createPull',
      comment: 'commentOnPull',
      comments: 'listPullComments',
      review: 'submitReview',
      merge: 'mergePull',
      close: 'closePull',
      reopen: 'reopenPull',
      ready: 'markPullReady',
      checks: 'getPullChecks',
      reviewComments: 'listReviewComments',
      reviewComment: 'createReviewComment',
      reviews: 'listReviews',
      readiness: 'getPullReadiness'
    }
  }
  // Capability flags (e.g. gitee milestones.dueRequired) appear in the matrix but are not methods.
  const flagsFor: Record<string, Record<string, Record<string, boolean>>> = {
    github: GITHUB_CAPS as any,
    gitee: GITEE_CAPS as any
  }
  for (const platform of ['github', 'gitee']) {
    const caps: any = flagsFor[platform]
    assert.deepEqual(matrix[platform].reviewVerdicts, caps.reviewVerdicts)
    for (const [group, names] of Object.entries(methodFor)) {
      const expected = Object.keys(names).filter((n) => caps[group][n] === true)
      const flags = Object.keys(caps[group]).filter((n) => n in caps[group] && caps[group][n] === true && !(n in names))
      assert.deepEqual([...matrix[platform][group]].filter((n: string) => !flags.includes(n)).sort(), expected.sort())
      for (const name of matrix[platform][group]) {
        if (flags.includes(name)) continue
        assert.equal(typeof api[platform][names[name]], 'function', platform + '.' + group + '.' + name)
      }
    }
  }
  assert.ok(matrix.github.pulls.includes('create'))
  assert.ok(matrix.gitee.pulls.includes('create'))
  assert.equal(matrix.gitee.pulls.includes('force_review'), false)
  assert.equal(matrix.gitee.pulls.includes('test_pass'), false)
  // Third platform: gitee declares milestones.dueRequired as a capability flag (not a method).
  assert.equal(GITEE_CAPS.milestones.dueRequired, true)
  assert.ok(matrix.gitee.milestones.includes('dueRequired'))
  assert.ok(matrix.gongfeng, 'gongfeng capabilities are present in the matrix')
  assert.equal(matrix.github.milestones.includes('dueRequired' as any), false)
})

test('pageOf honours an explicit total for the next-page cursor', () => {
  assert.equal(pageOf([1, 2], { page: 1, limit: 2, total: 2 }).page.nextPage, null)
  assert.equal(pageOf([1, 2], { page: 1, limit: 2, total: 3 }).page.nextPage, 2)
  assert.equal(pageOf([1, 2], { page: 1, limit: 2 }).page.nextPage, 2)
  assert.equal(pageOf([1], { page: 1, limit: 2 }).page.nextPage, null)
})

function routesWith(fetchImpl: any, config: any = {}) {
  const { routes } = createRoutes({
    ctx: { get: () => null },
    config,
    loadAccounts: async () => [
      { platform: 'github', token: 't' },
      { platform: 'gitee', token: 'g' }
    ],
    fetchImpl
  })
  return (name: string) => routes.find((r: any) => r.path.endsWith('/' + name))!
}

test('routes expose status capabilities, comment listings and pull create', async () => {
  const { fetchImpl } = mockFetch((rec) => {
    if (rec.url.endsWith('/user')) return { body: { login: 'u' } }
    if (rec.url.includes('/comments')) return { body: [] }
    if (rec.url.endsWith('/pulls') && rec.method === 'POST')
      return { status: 201, body: { number: 9, state: 'open', head: { ref: 'h', sha: 's' }, base: { ref: 'b', sha: 'b' }, title: 'T' } }
    if (rec.url.includes('/issues/1')) return { body: { number: 1, title: 'I', state: 'open', labels: [] } }
    return { body: [] }
  })
  const route = routesWith(fetchImpl, { writeEnabled: false })
  const status = await (await route('status').fetch(new Request('http://x/api/dsh-tracker/status'))).json()
  assert.equal(status.value.policy.autoMerge, undefined)
  assert.ok(status.value.capabilities.github.pulls.includes('create'))
  assert.equal(status.value.capabilities.gitee.pulls.includes('reviews'), false)
  assert.equal(status.value.capabilities.gitee.pulls.includes('review'), true)
  assert.equal(status.value.capabilities.github.pulls.includes('create'), true)
  assert.equal(status.value.capabilities.gitee.reviewVerdicts[0], 'force')
  const comments = await route('issue/comments').fetch(
    new Request('http://x/api/dsh-tracker/issue/comments?platform=github&project=alice/demo&number=1')
  )
  assert.equal(comments.status, 200)
  assert.equal((await comments.json()).value.items.length, 0)
  const blocked = await route('pull/create').fetch(
    new Request('http://x/api/dsh-tracker/pull/create', {
      method: 'POST',
      body: JSON.stringify({ platform: 'github', project: 'alice/demo', title: 'T', head: 'h', base: 'main' })
    })
  )
  assert.equal(blocked.status, 403)
  const routeW = routesWith(fetchImpl, { writeEnabled: true, allowRepos: ['alice/demo'] })
  const created = await routeW('pull/create').fetch(
    new Request('http://x/api/dsh-tracker/pull/create', {
      method: 'POST',
      body: JSON.stringify({ platform: 'github', project: 'alice/demo', title: 'T', head: 'h', base: 'main' })
    })
  )
  assert.equal(created.status, 200)
  assert.equal((await created.json()).value.number, 9)
  const missing = await routeW('pull/create').fetch(
    new Request('http://x/api/dsh-tracker/pull/create', {
      method: 'POST',
      body: JSON.stringify({ platform: 'github', project: 'alice/demo', title: 'T' })
    })
  )
  assert.equal(missing.status, 400)
})

test('routes merge rejects missing expectedHeadSha and still enforces write gating', async () => {
  const route = routesWith(async () => new Response('{}', { status: 200 }), { writeEnabled: false })
  const res = await route('pull/merge').fetch(
    new Request('http://x/api/dsh-tracker/pull/merge', {
      method: 'POST',
      body: JSON.stringify({ platform: 'github', project: 'alice/demo', number: 1, expectedHeadSha: 's' })
    })
  )
  assert.equal(res.status, 403)
  const routeW = routesWith(
    async () =>
      new Response(JSON.stringify({ number: 1, state: 'open', head: { sha: 's' }, base: { sha: 'b' }, merged: false }), { status: 200 }),
    {
      writeEnabled: true,
      allowRepos: ['*']
    }
  )
  const res2 = await routeW('pull/merge').fetch(
    new Request('http://x/api/dsh-tracker/pull/merge', {
      method: 'POST',
      body: JSON.stringify({ platform: 'github', project: 'alice/demo', number: 1 })
    })
  )
  assert.equal(res2.status, 400)
  const body = await res2.json()
  assert.equal(body.error.code, 'invalid')
})

test('createRoutes accepts gitee issue string numbers for comment listing', async () => {
  const seen: any[] = []
  const route = routesWith(async (url: any) => {
    seen.push(String(url))
    return new Response(JSON.stringify([]), { status: 200 })
  }, {})
  const res = await route('issue/comments').fetch(
    new Request('http://x/api/dsh-tracker/issue/comments?platform=gitee&project=alice/demo&number=IL00OX')
  )
  assert.equal(res.status, 200)
  assert.ok(seen.some((u) => u.includes('/issues/IL00OX/comments')))
})

test('GitHub issue paging advances even when the raw page is full of PRs', async () => {
  const raw = Array.from({ length: 3 }, (_, i) => ({ number: 100 + i, title: 'PR ' + i, state: 'open', pull_request: { url: 'x' } }))
  const { fetchImpl, calls } = mockFetch(() => ({ body: raw }))
  const adapter: any = createGithubAdapter({ token: 't', fetchImpl })
  const page = await adapter.listIssues(ghRef, { state: 'open', limit: 3, page: 1 })
  assert.equal(page.items.length, 0)
  assert.equal(page.page.nextPage, 2, 'a full raw page of filtered PRs must still offer the next page')
  assert.equal(new URL(calls[0].url).searchParams.get('per_page'), '3')
})

test('splitProject rejects extra segments, dot segments and URL-escaping characters', () => {
  assert.throws(() => splitProject('github', 'a/b/c'))
  assert.throws(() => splitProject('github', 'a/..'))
  assert.throws(() => splitProject('github', '/b'))
  assert.throws(() => splitProject('github', 'a/'))
  // Backslash is treated as a path separator by URL parsing: a\\..\\..\\victim/repo would escape.
  assert.throws(() => splitProject('github', 'a\\..\\..\\victim/repo'))
  assert.throws(() => splitProject('github', 'a?x=1/b'))
  assert.throws(() => splitProject('github', 'a#x/b'))
  assert.throws(() => splitProject('github', 'a b/c'))
  assert.throws(() => splitProject('github', 'a%2Fb/c'))
  // Unicode letters are legitimate in Gitee repository names.
  assert.equal(splitProject('gitee', '张三/仓库').path, '张三/仓库')
})

test('splitProject accepts nested groups only on platforms that support them', () => {
  const nested = 'gTenpayLctTeam/customer-service/fullm-biz/fullm-data-access'
  const ref = splitProject('gongfeng', nested)
  assert.equal(ref.path, nested)
  assert.equal(ref.id, nested)
  assert.equal(ref.host, 'git.woa.com')
  assert.equal(ref.owner, 'gTenpayLctTeam')
  assert.equal(ref.repo, 'customer-service/fullm-biz/fullm-data-access')
  // GitHub/Gitee keep the strict two-segment rule.
  assert.throws(() => splitProject('github', 'a/b/c'))
  assert.throws(() => splitProject('gitee', 'a/b/c'))
  // Unsafe segments are rejected on Gongfeng too, at any depth.
  for (const bad of ['a/../b', 'a//b', 'a/b/', '/a/b', 'a\\b/c', 'a/b?x=1', 'a/b#c', 'a/b c', 'a/%2Fb', 'a']) {
    assert.throws(() => splitProject('gongfeng', bad), 'must reject ' + bad)
  }
  // Bounded depth.
  assert.throws(() => splitProject('gongfeng', 'a/' + Array(25).fill('b').join('/')))
})
test('rate-limited upstream failures surface as HTTP 429', async () => {
  const route = routesWith(async () => new Response(JSON.stringify({ message: 'slow down' }), { status: 429 }), {})
  const res = await route('issues').fetch(new Request('http://x/api/dsh-tracker/issues?platform=github&project=alice/demo'))
  assert.equal(res.status, 429)
  const body = await res.json()
  assert.equal(body.error.code, 'rate_limited')
})

test('cross-site write requests are rejected before any upstream call', async () => {
  let upstream = 0
  const route = routesWith(
    async () => {
      upstream++
      return new Response(JSON.stringify({ number: 1, state: 'open', labels: [], milestone: null }), { status: 201 })
    },
    { writeEnabled: true, allowRepos: ['*'] }
  )
  const make = (site: any) =>
    new Request('http://x/api/dsh-tracker/issue/create', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(site ? { 'sec-fetch-site': site } : {}) },
      body: JSON.stringify({ platform: 'github', project: 'alice/demo', title: 'T' })
    })
  const blocked = await route('issue/create').fetch(make('cross-site'))
  assert.equal(blocked.status, 403)
  assert.equal((await blocked.json()).error.code, 'forbidden')
  assert.equal(upstream, 0)
  const allowed = await route('issue/create').fetch(make('same-origin'))
  assert.equal(allowed.status, 200)
  assert.equal(upstream, 1)
  const legacy = await route('issue/create').fetch(make(null))
  assert.equal(legacy.status, 200)
  assert.equal(upstream, 2)
})

test('Gitee issue listing sends the documented sort=updated value', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({ body: [] }))
  const adapter: any = createGiteeAdapter({ token: 't', fetchImpl })
  await adapter.listIssues({ platform: 'gitee', path: 'oschina/mcp-gitee' }, { state: 'open', page: 2, limit: 25 })
  const url = new URL(calls[0].url)
  assert.equal(url.searchParams.get('sort'), 'updated')
  assert.equal(url.searchParams.get('page'), '2')
  assert.equal(url.searchParams.get('per_page'), '25')
})

test('GitHub fork source branch deletion is refused when the head repo is outside allowRepos', async () => {
  const calls: any[] = []
  const fetchImpl = async (url: any, init: any = {}) => {
    const method = init.method ?? 'GET'
    calls.push(method + ' ' + String(url).replace('https://api.github.com', ''))
    if (String(url).includes('/merge'))
      return new Response(JSON.stringify({ merged: true, sha: 'abc', message: 'merged' }), { status: 200 })
    return new Response(
      JSON.stringify({
        number: 3,
        state: 'open',
        head: { ref: 'feat/x', sha: 's', repo: { full_name: 'bob/demo' } },
        base: { ref: 'main', sha: 'b' }
      }),
      {
        status: 200
      }
    )
  }
  const adapter: any = createGithubAdapter({ token: 't', fetchImpl })
  const result = await adapter.mergePull(ghRef, 3, {
    expectedHeadSha: 's',
    deleteBranch: true,
    canDeleteRepo: (repo: any) => repo === 'alice/demo'
  })
  assert.equal(result.merged, true)
  assert.equal(result.branchDeleted, false)
  assert.match(result.warning, /bob\/demo is outside allowRepos/)
  assert.ok(!calls.some((c) => c.startsWith('DELETE ')), 'must not DELETE a ref outside the write allowlist')
})

test('GitHub milestone edit can clear a due date with explicit null', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({ body: { number: 2, title: 'M', state: 'open', due_on: null } }))
  const adapter: any = createGithubAdapter({ token: 't', fetchImpl })
  const ms = await adapter.updateMilestone(ghRef, 2, { dueOn: null })
  assert.equal(calls[0].method, 'PATCH')
  assert.deepEqual(calls[0].body, { due_on: null })
  assert.equal(ms.dueOn, null)
})

test('Gitee progressing issues keep their raw state for round-tripping', () => {
  assert.equal(mapGiteeIssue({ number: 1, state: 'progressing' }, { owner: 'a', repo: 'b', host: 'gitee.com' }).rawState, 'progressing')
  assert.equal(mapGiteeIssue({ number: 1, state: 'open' }, { owner: 'a', repo: 'b', host: 'gitee.com' }).state, 'open')
})

test('allowRepos limits fork-branch deletion at the route layer', async () => {
  const calls: any[] = []
  const fetchImpl = async (url: any, init: any = {}) => {
    const method = init.method ?? 'GET'
    calls.push(method + ' ' + String(url).replace('https://api.github.com', ''))
    if (String(url).includes('/merge'))
      return new Response(JSON.stringify({ merged: true, sha: 'abc', message: 'merged' }), { status: 200 })
    return new Response(
      JSON.stringify({
        number: 3,
        state: 'open',
        head: { ref: 'feat/x', sha: 's', repo: { full_name: 'bob/demo' } },
        base: { ref: 'main', sha: 'b' }
      }),
      {
        status: 200
      }
    )
  }
  const { routes } = createRoutes({
    ctx: {},
    config: { writeEnabled: true, allowRepos: ['alice/demo'] },
    loadAccounts: async () => [{ platform: 'github', token: 't' }],
    fetchImpl
  })
  const merge = routes.find((r: any) => r.path.endsWith('/pull/merge'))!
  const res = await merge.fetch(
    new Request('http://x/api/dsh-tracker/pull/merge', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ platform: 'github', project: 'alice/demo', number: 3, expectedHeadSha: 's', deleteBranch: true })
    })
  )
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.value.branchDeleted, false)
  assert.match(json.value.warning, /allowRepos/)
  assert.ok(!calls.some((c) => c.startsWith('DELETE ')))
})

test('installRoutes registers all routes through the DSH connection and disposes them via effects', async () => {
  const { installRoutes } = await import('../../src/host/routes/index.ts')
  const registered: any[] = []
  const effects: any[] = []
  const ctx = {
    get(name: any) {
      if (name !== 'connection') return null
      return {
        fetch: {
          register(route: any) {
            registered.push(route)
            return () => {
              const i = registered.indexOf(route)
              if (i >= 0) registered.splice(i, 1)
            }
          }
        }
      }
    },
    effect(fn: any, label: any) {
      const dispose = fn()
      effects.push({ label, dispose })
      return dispose
    }
  }
  const disposers = installRoutes(ctx, {}, { loadAccounts: async () => [], fetchImpl: async () => new Response('{}') })
  assert.equal(registered.length, 48)
  assert.equal(disposers.length, 48)
  assert.ok(registered.some((r: any) => r.path === '/api/dsh-tracker/status'))
  assert.ok(registered.some((r: any) => r.path === '/api/dsh-tracker/audit'))
  assert.ok(registered.some((r: any) => r.path === '/api/dsh-tracker/settings' && r.methods.includes('GET') && r.methods.includes('POST')))
  assert.ok(registered.some((r: any) => r.path === '/api/dsh-tracker/local' && r.methods.includes('GET')))
  assert.ok(registered.some((r: any) => r.path === '/api/dsh-tracker/local/repo' && r.methods.includes('GET')))
  assert.ok(effects.some((e: any) => /dsh-tracker:/.test(e.label)))
  for (const d of disposers) if (typeof d === 'function') d()
  assert.equal(registered.length, 0)
})

test('create/update routes reject missing titles with invalid before calling upstream', async () => {
  let upstream = 0
  const route = routesWith(
    async () => {
      upstream++
      return new Response(JSON.stringify({ number: 1, state: 'open', title: 'T', labels: [], milestone: null }), { status: 201 })
    },
    { writeEnabled: true, allowRepos: ['*'] }
  )
  const post = (path: any, body: any) =>
    route(path).fetch(
      new Request('http://x/api/dsh-tracker/' + path, {
        method: 'POST',
        body: JSON.stringify({ platform: 'github', project: 'alice/demo', ...body })
      })
    )
  const noTitle = await post('issue/create', { body: 'x' })
  assert.equal(noTitle.status, 400)
  assert.equal((await noTitle.json()).error.code, 'invalid')
  const blank = await post('milestone/create', { title: '   ' })
  assert.equal(blank.status, 400)
  const emptyUpdate = await post('milestone/update', { number: 3, patch: { title: '' } })
  assert.equal(emptyUpdate.status, 400)
  const emptyIssueTitle = await post('issue/update', { number: 3, patch: { title: '   ' } })
  assert.equal(emptyIssueTitle.status, 400)
  assert.equal((await emptyIssueTitle.json()).error.code, 'invalid')
  assert.equal(upstream, 0)
})

test('projects route keeps the working platform when another platform fails', async () => {
  const fetchImpl = async (url: any) => {
    const u = String(url)
    if (u.includes('api.github.com/user/repos')) {
      return new Response(JSON.stringify([{ id: 1, full_name: 'alice/demo', html_url: 'h', default_branch: 'main' }]), { status: 200 })
    }
    if (u.includes('gitee.com')) return new Response(JSON.stringify({ message: 'token expired' }), { status: 401 })
    return new Response('{}', { status: 200 })
  }
  const { routes } = createRoutes({
    ctx: {},
    config: {},
    loadAccounts: async () => [
      { platform: 'github', token: 't' },
      { platform: 'gitee', token: 'g' }
    ],
    fetchImpl
  })
  const projects = routes.find((r: any) => r.path.endsWith('/projects'))!
  const res = await projects.fetch(new Request('http://x/api/dsh-tracker/projects'))
  assert.equal(res.status, 200)
  const json = await res.json()
  assert.equal(json.ok, true)
  assert.equal(json.value.items.length, 1)
  assert.equal(json.value.items[0].path, 'alice/demo')
  assert.equal(json.value.failures.length, 1)
  assert.equal(json.value.failures[0].platform, 'gitee')
  assert.equal(json.value.failures[0].code, 'unauthorized')
  assert.ok(!JSON.stringify(json).includes('"g"'), 'failed platform must not leak its token')
})

test('GitHub 403 rate-limit responses are classified as rate_limited and retried on GET', async () => {
  let calls = 0
  const fetchImpl = async () => {
    calls++
    if (calls === 1) {
      return new Response(JSON.stringify({ message: 'API rate limit exceeded for user' }), {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '9999999999' }
      })
    }
    return new Response(JSON.stringify({ login: 'alice' }), { status: 200 })
  }
  const { createGithubAdapter } = await import('../../src/host/platforms/github.ts')
  const adapter: any = createGithubAdapter({ token: 't', fetchImpl })
  const user = await adapter.verifyAuth()
  assert.equal(user.login, 'alice')
  assert.equal(calls, 2, 'GET should retry after a primary rate-limit 403')
})

test('a plain 403 permission error stays forbidden and is not retried', async () => {
  let calls = 0
  const fetchImpl = async () => {
    calls++
    return new Response(JSON.stringify({ message: 'Resource not accessible by integration' }), { status: 403 })
  }
  const { createGithubAdapter } = await import('../../src/host/platforms/github.ts')
  const adapter: any = createGithubAdapter({ token: 't', fetchImpl })
  await assert.rejects(
    () => adapter.verifyAuth(),
    (e: any) => e.code === 'forbidden' && e.retryable === false
  )
  assert.equal(calls, 1)
})

test('non-integer / path-like issue numbers are rejected before any upstream call (allowRepos cannot be bypassed)', async () => {
  let calls = 0
  const fetchImpl = async () => {
    calls++
    return new Response('{}', { status: 200 })
  }
  const { routes } = createRoutes({
    ctx: {},
    config: { writeEnabled: true, allowRepos: ['allowed/repo'] },
    loadAccounts: async () => [{ platform: 'github', token: 't' }],
    fetchImpl
  })
  const evil = '1/../../../../repos/victim/repo/issues/9'
  const issue = routes.find((r: any) => r.path.endsWith('/issue'))!
  const commented = routes.find((r: any) => r.path.endsWith('/issue/comment'))!
  const attempts: [any, any][] = [
    [issue, { method: 'GET' }],
    [
      commented,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ platform: 'github', project: 'allowed/repo', number: evil, body: 'x' })
      }
    ]
  ]
  for (const [route, init] of attempts) {
    const u = new URL('http://x/api/dsh-tracker/issue/comment')
    u.searchParams.set('platform', 'github')
    u.searchParams.set('project', 'allowed/repo')
    u.searchParams.set('number', evil)
    const req = route === issue ? new Request(u) : new Request('http://x/api/dsh-tracker/issue/comment', init)
    const res = await route.fetch(req)
    assert.equal(res.status, 400)
    const json = await res.json()
    assert.equal(json.error.code, 'invalid')
  }
  assert.equal(calls, 0, 'invalid numbers must be rejected before calling upstream')
})

test('issue detail rejects unsafe ids (path separators, dots, whitespace)', async () => {
  const { routes } = createRoutes({ ctx: {}, config: {}, loadAccounts: async () => [{ platform: 'github', token: 't' }] })
  const issue = routes.find((r: any) => r.path.endsWith('/issue'))!
  for (const bad of ['', '1.5', '1/../2', '..', '1%2F2', 'a b']) {
    const u = new URL('http://x/api/dsh-tracker/issue')
    u.searchParams.set('platform', 'github')
    u.searchParams.set('project', 'a/b')
    u.searchParams.set('number', bad)
    const res = await issue.fetch(new Request(u))
    assert.equal(res.status, 400, 'expected 400 for ' + bad)
  }
})

test('unknown state filters are rejected with 400 before upstream calls', async () => {
  let calls = 0
  const fetchImpl = async () => {
    calls++
    return new Response('[]', { status: 200 })
  }
  const { routes } = createRoutes({ ctx: {}, config: {}, loadAccounts: async () => [{ platform: 'github', token: 't' }], fetchImpl })
  const u = new URL('http://x/api/dsh-tracker/issues')
  u.searchParams.set('platform', 'github')
  u.searchParams.set('project', 'a/b')
  u.searchParams.set('state', 'open&per_page=1')
  const res = await routes.find((r: any) => r.path.endsWith('/issues'))!.fetch(new Request(u))
  assert.equal(res.status, 400)
  const body = await res.json()
  assert.equal(body.error.code, 'invalid')
  assert.equal(calls, 0)
})

test('pull/create rejects whitespace-only title, head or base before upstream', async () => {
  let calls = 0
  const route = routesWith(
    async () => {
      calls++
      return new Response(JSON.stringify({ number: 1, state: 'open' }), { status: 201 })
    },
    { writeEnabled: true, allowRepos: ['*'] }
  )
  for (const [field, value] of [
    ['title', '   '],
    ['head', ' '],
    ['base', '  ']
  ]) {
    const res = await route('pull/create').fetch(
      new Request('http://x/api/dsh-tracker/pull/create', {
        method: 'POST',
        body: JSON.stringify({ platform: 'github', project: 'alice/demo', title: 'T', head: 'feature', base: 'main', [field]: value })
      })
    )
    assert.equal(res.status, 400, field)
    assert.equal((await res.json()).error.code, 'invalid')
  }
  assert.equal(calls, 0)
})

test('dryRun returns a plan without any upstream write and is audited', async () => {
  const os = await import('node:os')
  const path = await import('node:path')
  const fs = await import('node:fs/promises')
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-hub-audit-'))
  let upstream = 0
  const fetchImpl = async () => {
    upstream++
    return new Response('{}', { status: 200 })
  }
  const { routes } = createRoutes({
    ctx: {},
    config: { writeEnabled: true, allowRepos: ['alice/demo'], stateDir: dir },
    loadAccounts: async () => [{ platform: 'github', token: 't' }],
    fetchImpl
  })
  const route = routes.find((r: any) => r.path.endsWith('/issue/create'))!
  const res = await route.fetch(
    new Request('http://x/api/dsh-tracker/issue/create', {
      method: 'POST',
      body: JSON.stringify({ platform: 'github', project: 'alice/demo', title: 'Dry run issue', dryRun: true })
    })
  )
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.value.dryRun, true)
  assert.equal(body.value.executed, false)
  assert.equal(body.value.plan.action, 'issue.create')
  assert.equal(body.value.plan.title, 'Dry run issue')
  assert.equal(upstream, 0, 'dry-run must not call upstream')
  const audit = await (
    await routes.find((r: any) => r.path.endsWith('/audit'))!.fetch(new Request('http://x/api/dsh-tracker/audit'))
  ).json()
  assert.equal(audit.value.entries.at(-1).outcome, 'dry_run')
  assert.equal(audit.value.entries.at(-1).action, 'issue.create')
  await fs.rm(dir, { recursive: true, force: true })
})

test('same idempotencyKey replays the first write result without a second upstream call; audit has entries', async () => {
  const os = await import('node:os')
  const path = await import('node:path')
  const fs = await import('node:fs/promises')
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-hub-idem-'))
  let creates = 0
  const fetchImpl = async (url: any, init: any = {}) => {
    if ((init.method ?? 'GET') === 'POST' && String(url).endsWith('/issues')) {
      creates++
      return new Response(JSON.stringify({ number: 42, title: 'I', state: 'open', labels: [] }), { status: 201 })
    }
    return new Response('{}', { status: 200 })
  }
  const { routes } = createRoutes({
    ctx: {},
    config: { writeEnabled: true, allowRepos: ['alice/demo'], stateDir: dir },
    loadAccounts: async () => [{ platform: 'github', token: 't' }],
    fetchImpl
  })
  const route = routes.find((r: any) => r.path.endsWith('/issue/create'))!
  const post = () =>
    route.fetch(
      new Request('http://x/api/dsh-tracker/issue/create', {
        method: 'POST',
        body: JSON.stringify({ platform: 'github', project: 'alice/demo', title: 'Once', idempotencyKey: 'k-1' })
      })
    )
  const first = await (await post()).json()
  const second = await (await post()).json()
  assert.equal(creates, 1, 'second call must replay the first result, not POST again')
  assert.equal(first.value.number, 42)
  assert.equal(second.value.number, 42)
  assert.equal(second.value.replayed, true)
  const audit = await (
    await routes.find((r: any) => r.path.endsWith('/audit'))!.fetch(new Request('http://x/api/dsh-tracker/audit'))
  ).json()
  assert.ok(audit.value.entries.some((e: any) => e.action === 'issue.create' && e.outcome === 'ok'))
  await fs.rm(dir, { recursive: true, force: true })
})

test('pagination parameters are validated before any upstream call: malformed page/limit return 400 invalid', async () => {
  let calls = 0
  const route = routesWith(async () => {
    calls++
    return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } })
  })
  const qs = 'platform=github&project=alice/demo'
  for (const bad of ['page=abc', 'page=0', 'page=-1', 'page=1.5', 'page=1e999', 'limit=abc', 'limit=0', 'limit=101', 'limit=-5']) {
    for (const name of ['issues', 'pulls']) {
      const res = await route(name).fetch(new Request('http://x/api/dsh-tracker/' + name + '?' + qs + '&' + bad))
      assert.equal(res.status, 400, name + ' ' + bad)
      const body = await res.json()
      assert.equal(body.error.code, 'invalid')
      assert.match(body.error.message, /page|limit/)
    }
  }
  assert.equal(calls, 0, 'invalid paging must be rejected before touching the upstream API')
  // valid values are still accepted
  const ok = await route('issues').fetch(new Request('http://x/api/dsh-tracker/issues?' + qs + '&page=2&limit=25'))
  assert.equal(ok.status, 200)
  assert.equal(calls, 1)
})

test('idempotencyKey is scoped to action, platform, project and number: another target never replays an unrelated result', async () => {
  const os = await import('node:os')
  const path = await import('node:path')
  const fs = await import('node:fs/promises')
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-hub-idem-scope-'))
  let creates = 0
  let comments = 0
  const fetchImpl = async (url: any, init: any = {}) => {
    const u = String(url)
    if ((init.method ?? 'GET') === 'POST' && u.endsWith('/issues')) {
      creates++
      return new Response(JSON.stringify({ number: 100 + creates, title: 'I', state: 'open', labels: [] }), { status: 201 })
    }
    if ((init.method ?? 'GET') === 'POST' && /\/issues\/\d+\/comments$/.test(u)) {
      comments++
      return new Response(JSON.stringify({ id: comments, body: 'hi', created_at: '2026-12-23T00:00:00Z' }), { status: 201 })
    }
    return new Response('{}', { status: 200 })
  }
  const { routes } = createRoutes({
    ctx: {},
    config: { writeEnabled: true, allowRepos: ['alice/demo', 'alice/other'], stateDir: dir },
    loadAccounts: async () => [{ platform: 'github', token: 't' }],
    fetchImpl
  })
  const route = (suffix: any) => routes.find((r: any) => r.path.endsWith(suffix))!
  const post = (suffix: any, body: any) =>
    route(suffix)
      .fetch(new Request('http://x/api/dsh-tracker' + suffix, { method: 'POST', body: JSON.stringify(body) }))
      .then((r) => r.json())
  // same raw key, same target -> replay
  const a1 = await post('/issue/create', { platform: 'github', project: 'alice/demo', title: 'Once', idempotencyKey: 'shared' })
  const a2 = await post('/issue/create', { platform: 'github', project: 'alice/demo', title: 'Once', idempotencyKey: 'shared' })
  assert.equal(a1.value.number, 101)
  assert.equal(a2.value.number, 101)
  assert.equal(a2.value.replayed, true)
  assert.equal(creates, 1)
  // same raw key, different repository -> must actually create there
  const b = await post('/issue/create', { platform: 'github', project: 'alice/other', title: 'Once', idempotencyKey: 'shared' })
  assert.equal(b.value.number, 102)
  assert.equal(b.value.replayed, undefined)
  assert.equal(creates, 2)
  // same raw key, different action -> must actually comment
  const c = await post('/issue/comment', { platform: 'github', project: 'alice/demo', number: '5', body: 'hi', idempotencyKey: 'shared' })
  assert.equal(comments, 1)
  assert.equal(c.value.id, '1')
  // same raw key, different issue number on another comment action -> must not replay the first comment
  const d = await post('/issue/comment', { platform: 'github', project: 'alice/demo', number: '6', body: 'hi', idempotencyKey: 'shared' })
  assert.equal(comments, 2)
  assert.equal(d.value.id, '2')
  await fs.rm(dir, { recursive: true, force: true })
})

test('idempotency cache expires entries after its TTL and a fresh write reaches upstream again', async () => {
  const os = await import('node:os')
  const path = await import('node:path')
  const fs = await import('node:fs/promises')
  const { createIdempotency } = await import('../../src/host/services/governance.ts')
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-hub-idem-ttl-'))
  let now = 1000
  const ctx = { __stateDir: dir }
  const config = { stateDir: dir }
  const cache = createIdempotency(ctx, config, { ttlMs: 100, now: () => now })
  let calls = 0
  const run = () =>
    cache.run('scope|k', async () => {
      calls++
      return { n: calls }
    })
  const a = await run()
  assert.equal(a.replayed, false)
  now = 1050
  const b = await run()
  assert.equal(b.replayed, true)
  now = 2000
  const c = await run()
  assert.equal(c.replayed, false, 'entry older than the TTL must execute again')
  assert.equal(calls, 2)
  // A brand-new gateway instance sharing the same directory must see the refreshed entry.
  const fresh = createIdempotency(ctx, config, { ttlMs: 100, now: () => now })
  const d = await fresh.run('scope|k', async () => {
    calls++
    return { n: calls }
  })
  assert.equal(d.replayed, true)
  assert.equal(d.value.n, 2)
  await fs.rm(dir, { recursive: true, force: true })
})

test('concurrent writes with the same idempotencyKey across two route instances issue one upstream request', async () => {
  const os = await import('node:os')
  const path = await import('node:path')
  const fs = await import('node:fs/promises')
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-hub-idem-race-'))
  let creates = 0
  let release: any
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const fetchImpl = async (url: any, init: any = {}) => {
    if ((init.method ?? 'GET') === 'POST' && String(url).endsWith('/issues')) {
      creates++
      await gate
      return new Response(JSON.stringify({ number: 500 + creates, title: 'I', state: 'open', labels: [] }), { status: 201 })
    }
    return new Response('{}', { status: 200 })
  }
  const config = { writeEnabled: true, allowRepos: ['alice/demo'], stateDir: dir }
  // Two independent route instances mirror a UI request and an agent tool call (each call builds its own gateway).
  const a = createRoutes({ ctx: {}, config, loadAccounts: async () => [{ platform: 'github', token: 't' }], fetchImpl }).routes.find(
    (r: any) => r.path.endsWith('/issue/create')
  )!
  const b = createRoutes({ ctx: {}, config, loadAccounts: async () => [{ platform: 'github', token: 't' }], fetchImpl }).routes.find(
    (r: any) => r.path.endsWith('/issue/create')
  )!
  const body = JSON.stringify({ platform: 'github', project: 'alice/demo', title: 'Once', idempotencyKey: 'race-key' })
  const req = () => new Request('http://x/api/dsh-tracker/issue/create', { method: 'POST', body })
  const p1 = a.fetch(req())
  const p2 = b.fetch(req())
  // Let both requests reach the gateway before releasing the upstream response.
  await new Promise((r) => setTimeout(r, 40))
  release()
  const [r1, r2] = await Promise.all([p1, p2])
  const [j1, j2] = [await r1.json(), await r2.json()]
  assert.equal(r1.status, 200)
  assert.equal(r2.status, 200)
  assert.equal(creates, 1, 'the shared in-flight promise must collapse concurrent identical writes to one POST')
  assert.equal(j1.value.number, 501)
  assert.equal(j2.value.number, 501)
  await fs.rm(dir, { recursive: true, force: true })
})

test('failed write is audited as error and is not cached for idempotency', async () => {
  const os = await import('node:os')
  const path = await import('node:path')
  const fs = await import('node:fs/promises')
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-hub-err-'))
  let calls = 0
  const fetchImpl = async () => {
    calls++
    return new Response(JSON.stringify({ message: 'boom' }), { status: 500 })
  }
  const { routes } = createRoutes({
    ctx: {},
    config: { writeEnabled: true, allowRepos: ['*'], stateDir: dir },
    loadAccounts: async () => [{ platform: 'github', token: 't' }],
    fetchImpl
  })
  const route = routes.find((r: any) => r.path.endsWith('/issue/create'))!
  const body = { platform: 'github', project: 'alice/demo', title: 'Boom', idempotencyKey: 'k-err' }
  const r1 = await route.fetch(new Request('http://x/api/dsh-tracker/issue/create', { method: 'POST', body: JSON.stringify(body) }))
  assert.equal(r1.status, 502)
  const audit = await (
    await routes.find((r: any) => r.path.endsWith('/audit'))!.fetch(new Request('http://x/api/dsh-tracker/audit'))
  ).json()
  assert.equal(audit.value.entries.at(-1).outcome, 'error')
  assert.equal(audit.value.entries.at(-1).code, 'unavailable')
  // a failed call must not poison the key: retry is allowed to call upstream again
  await route.fetch(new Request('http://x/api/dsh-tracker/issue/create', { method: 'POST', body: JSON.stringify(body) }))
  assert.equal(calls, 2)
  await fs.rm(dir, { recursive: true, force: true })
})

test('allowHosts blocks an apiBase not in the allowlist before any upstream call and reports it in /status problems', async () => {
  let upstream = 0
  const fetchImpl = async () => {
    upstream++
    return new Response('{}', { status: 200 })
  }
  const { routes } = createRoutes({
    ctx: {},
    config: { allowHosts: ['ghe.example.com'] },
    loadAccounts: async () => [{ platform: 'github', token: 't', apiBase: 'https://evil.example.com/api' }],
    fetchImpl
  })
  const projects = routes.find((r: any) => r.path.endsWith('/projects'))!
  const res = await projects.fetch(new Request('http://x/api/dsh-tracker/projects'))
  assert.equal(res.status, 200)
  const body = await res.json()
  assert.equal(body.value.items.length, 0)
  assert.ok(body.value.failures.some((f: any) => f.code === 'forbidden' && /allowHosts/.test(f.message)))
  assert.equal(upstream, 0)
  const status = await (
    await routes.find((r: any) => r.path.endsWith('/status'))!.fetch(new Request('http://x/api/dsh-tracker/status'))
  ).json()
  assert.ok(status.value.problems.some((p: any) => p.code === 'forbidden'))
  assert.deepEqual(status.value.policy.allowHosts, ['ghe.example.com'])
  assert.equal(status.value.policy.dryRun, false)
})

test('projects route forwards page/q to adapters and returns a nextPage cursor', async () => {
  const seen: any[] = []
  const fetchImpl = async (url: any) => {
    seen.push(String(url))
    // github: full page => next page; gitee: short page => no next page
    if (String(url).includes('api.github.com/user/repos')) {
      return new Response(JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ id: i, full_name: 'a/r' + i, default_branch: 'main' }))), {
        status: 200
      })
    }
    return new Response(JSON.stringify([{ id: 1, full_name: 'g/r', default_branch: 'main' }]), { status: 200 })
  }
  const { routes } = createRoutes({
    ctx: {},
    config: { stateDir: (await import('node:os')).tmpdir() + '/dsh-hub-projtest-' + process.pid },
    loadAccounts: async () => [
      { platform: 'github', token: 't' },
      { platform: 'gitee', token: 'g' }
    ],
    fetchImpl
  })
  const projects = routes.find((r: any) => r.path.endsWith('/projects'))!
  const res = await projects.fetch(new Request('http://x/api/dsh-tracker/projects?page=2&limit=50&q=r'))
  const body = await res.json()
  assert.equal(body.value.page.number, 2)
  assert.equal(body.value.page.nextPage, 3)
  assert.ok(seen.some((u) => u.includes('page=2') && u.includes('per_page=50')))
})

test('pull/checks, pull/review-comments expose CI and inline comments via routes', async () => {
  const { fetchImpl, calls } = mockFetch((rec) => {
    if (rec.url.includes('/pulls/7/check-runs') || rec.url.includes('/check-runs'))
      return { body: { total_count: 1, check_runs: [{ id: 1, name: 'ci', status: 'completed', conclusion: 'success' }] } }
    if (rec.url.includes('/pulls/7/comments')) return { body: [{ id: 2, body: 'nit', path: 'a.js', line: 4, user: { login: 'b' } }] }
    if (rec.url.includes('/pulls/7/reviews')) return { body: [] }
    if (rec.url.includes('/pulls/7/status')) return { body: { state: 'success', statuses: [] } }
    if (rec.url.includes('/pulls/7'))
      return { body: { id: 77, number: 7, state: 'open', head: { ref: 'f', sha: 'abc' }, base: { ref: 'main', sha: 'b' } } }
    return { body: [] }
  })
  const route = routesWith(fetchImpl, { writeEnabled: false })
  const checks = await route('pull/checks').fetch(
    new Request('http://x/api/dsh-tracker/pull/checks?platform=github&project=alice/demo&number=7')
  )
  assert.equal(checks.status, 200)
  const cj = await checks.json()
  assert.equal(cj.value.state, 'success')
  assert.equal(cj.value.checks[0].name, 'ci')
  const rc = await route('pull/review-comments').fetch(
    new Request('http://x/api/dsh-tracker/pull/review-comments?platform=github&project=alice/demo&number=7')
  )
  assert.equal(rc.status, 200)
  assert.equal((await rc.json()).value.items[0].line, 4)
  const reviews = await route('pull/reviews').fetch(
    new Request('http://x/api/dsh-tracker/pull/reviews?platform=github&project=alice/demo&number=7')
  )
  assert.equal(reviews.status, 200)
  const blocked = await route('pull/review-comment').fetch(
    new Request('http://x/api/dsh-tracker/pull/review-comment', {
      method: 'POST',
      body: JSON.stringify({ platform: 'github', project: 'alice/demo', number: 7, path: 'a.js', line: 4, body: 'nit' })
    })
  )
  assert.equal(blocked.status, 403)
  const allowed = routesWith(fetchImpl, { writeEnabled: true, allowRepos: ['alice/demo'] })('pull/review-comment')
  const posted = await allowed.fetch(
    new Request('http://x/api/dsh-tracker/pull/review-comment', {
      method: 'POST',
      body: JSON.stringify({ platform: 'github', project: 'alice/demo', number: 7, path: 'a.js', line: 4, body: 'nit' })
    })
  )
  assert.equal(posted.status, 200)
  const pb = calls.find((c) => c.method === 'POST' && c.url.includes('/pulls/7/comments'))!
  assert.ok(pb, 'POST upstream pull comment expected')
  assert.deepEqual(pb.body, { body: 'nit', path: 'a.js', line: 4, side: 'RIGHT' })
})

test('review-comment route accepts either line or position; missing both is invalid; gitee adapter gets position only', async () => {
  const { fetchImpl, calls } = mockFetch((rec) => {
    if (rec.url.includes('/pulls/7/comments')) return { body: { id: 9, body: 'nit', path: 'a.js', new_line: 4, user: { login: 'b' } } }
    return { body: { id: 77, number: 7, state: 'open', head: { ref: 'f', sha: 'abc' }, base: { ref: 'main', sha: 'b' } } }
  })
  const route = routesWith(fetchImpl, { writeEnabled: true, allowRepos: ['alice/demo'] })('pull/review-comment')
  const post = (body: any) =>
    route.fetch(
      new Request('http://x/api/dsh-tracker/pull/review-comment', {
        method: 'POST',
        body: JSON.stringify({ platform: 'gitee', project: 'alice/demo', number: 7, path: 'a.js', body: 'nit', ...body })
      })
    )
  // Missing both line and position is rejected by the route before any adapter call.
  const neither = await post({})
  assert.equal(neither.status, 400)
  assert.equal((await neither.json()).error.code, 'invalid')
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0)
  // Gitee adapter is called with position only when position is provided (route no longer special-cases platform error text).
  const ok = await post({ position: 2 })
  assert.equal(ok.status, 200)
  const pb = calls.find((c) => c.method === 'POST' && c.url.includes('/pulls/7/comments'))!
  assert.deepEqual(pb.body, { body: 'nit', path: 'a.js', position: 2 })
})

test('review-comment route: GitHub adapter still requires line; line-only input to gitee adapter is rejected by the adapter', async () => {
  const { fetchImpl, calls } = mockFetch((rec) => {
    if (rec.url.includes('/pulls/7/comments')) return { body: { id: 9, body: 'nit', path: 'a.js', new_line: 4, user: { login: 'b' } } }
    return { body: { id: 77, number: 7, state: 'open', head: { ref: 'f', sha: 'abc' }, base: { ref: 'main', sha: 'b' } } }
  })
  const route = routesWith(fetchImpl, { writeEnabled: true, allowRepos: ['alice/demo'] })('pull/review-comment')
  const post = (platform: string, extra: any) =>
    route.fetch(
      new Request('http://x/api/dsh-tracker/pull/review-comment', {
        method: 'POST',
        body: JSON.stringify({ platform, project: 'alice/demo', number: 7, path: 'a.js', body: 'nit', ...extra })
      })
    )
  // GitHub needs line: a position-only request passes the route gate but is rejected by the GitHub adapter.
  const ghPosOnly = await post('github', { position: 2 })
  assert.equal(ghPosOnly.status, 400)
  assert.match((await ghPosOnly.json()).error.message, /line/)
  // GitHub with line works.
  const ghOk = await post('github', { line: 4 })
  assert.equal(ghOk.status, 200)
  const pb = calls.find((c) => c.method === 'POST' && c.url.includes('/pulls/7/comments'))!
  assert.deepEqual(pb.body, { body: 'nit', path: 'a.js', line: 4, side: 'RIGHT' })
})

test('GitHub markPullReady uses GraphQL for a draft, no-ops a non-draft, and refuses a closed PR', async () => {
  const draft = {
    number: 3,
    state: 'open',
    draft: true,
    node_id: 'PR_kwDO123',
    head: { ref: 'x', sha: 's' },
    base: { ref: 'main', sha: 'b' }
  }
  let draftNow = true
  const { fetchImpl, calls } = mockFetch((rec) => {
    if (rec.url.endsWith('/graphql')) {
      draftNow = false
      return { body: { data: { markPullRequestReadyForReview: { pullRequest: { number: 3, isDraft: false, state: 'OPEN' } } } } }
    }
    return { body: { ...draft, draft: draftNow } }
  })
  const adapter: any = createGithubAdapter({ token: 't', fetchImpl })
  const ready = await adapter.markPullReady(ghRef, 3)
  assert.equal(ready.isDraft, false)
  const gql = calls.find((c) => c.url.endsWith('/graphql'))
  assert.ok(gql, 'draft -> ready must call GraphQL')
  assert.equal(gql.method, 'POST')
  assert.match(gql.body.query, /markPullRequestReadyForReview/)
  assert.equal(gql.body.variables.id, 'PR_kwDO123')
  assert.equal(gql.headers.Authorization, 'Bearer t')
  // Already ready: no GraphQL call is needed.
  draftNow = false
  calls.length = 0
  const again = await adapter.markPullReady(ghRef, 3)
  assert.equal(again.isDraft, false)
  assert.equal(
    calls.some((c) => c.url.endsWith('/graphql')),
    false
  )
  // Closed PR: conflict before any write.
  draftNow = true
  const closed = mockFetch(() => ({ body: { ...draft, state: 'closed', merged_at: '2026-01-01T00:00:00Z' } }))
  const closedAdapter: any = createGithubAdapter({ token: 't', fetchImpl: closed.fetchImpl })
  await assert.rejects(
    () => closedAdapter.markPullReady(ghRef, 3),
    (e: any) => e.code === 'conflict'
  )
  assert.equal(
    closed.calls.some((c) => c.method === 'POST'),
    false
  )
})

test('pull/ready route is write-gated, requires writeEnabled + allowRepos and reports unsupported on Gitee', async () => {
  let draftNow2 = true
  const { fetchImpl, calls } = mockFetch((rec) => {
    if (rec.url.endsWith('/graphql')) {
      draftNow2 = false
      return { body: { data: { markPullRequestReadyForReview: { pullRequest: { number: 7, isDraft: false, state: 'OPEN' } } } } }
    }
    return {
      body: { number: 7, state: 'open', draft: draftNow2, node_id: 'PR_7', head: { ref: 'fix', sha: 's' }, base: { ref: 'main', sha: 'b' } }
    }
  })
  const blocked = routesWith(fetchImpl, { writeEnabled: false })
  const res = await blocked('pull/ready').fetch(
    new Request('http://x/api/dsh-tracker/pull/ready', {
      method: 'POST',
      body: JSON.stringify({ platform: 'github', project: 'alice/demo', number: 7 })
    })
  )
  assert.equal(res.status, 403)
  assert.equal(calls.length, 0, 'no upstream call when the write gate is closed')
  const allowed = routesWith(fetchImpl, { writeEnabled: true, allowRepos: ['alice/demo'] })
  const ok = await allowed('pull/ready').fetch(
    new Request('http://x/api/dsh-tracker/pull/ready', {
      method: 'POST',
      body: JSON.stringify({ platform: 'github', project: 'alice/demo', number: 7 })
    })
  )
  assert.equal(ok.status, 200)
  assert.equal((await ok.json()).value.isDraft, false)
  assert.ok(calls.some((c) => c.url.endsWith('/graphql')))
  // Gitee has no ready capability; the route must answer unsupported without writing.
  const ge = await allowed('pull/ready').fetch(
    new Request('http://x/api/dsh-tracker/pull/ready', {
      method: 'POST',
      body: JSON.stringify({ platform: 'gitee', project: 'alice/demo', number: 7 })
    })
  )
  assert.equal(ge.status, 400)
  assert.match((await ge.json()).error.message, /not supported/)
})

test('pull/readiness route returns the advisory summary and marks stale checks against the live head', async () => {
  const { fetchImpl, calls } = mockFetch((rec) => {
    const u = rec.url
    if (u.endsWith('/graphql'))
      return {
        body: { data: { repository: { pullRequest: { reviewDecision: 'REVIEW_REQUIRED', mergeable: true, mergeStateStatus: 'CLEAN' } } } }
      }
    if (u.includes('/commits/abc/check-runs'))
      return { body: { check_runs: [{ id: 1, name: 'ci', status: 'completed', conclusion: 'success' }] } }
    if (u.includes('/commits/abc/status')) return { body: { state: 'success', statuses: [] } }
    if (u.includes('/branches/main/protection'))
      return { body: { required_status_checks: { contexts: ['ci'], checks: [{ context: 'ci' }] } } }
    if (u.includes('/pulls/7/reviews')) return { body: [] }
    if (u.includes('/pulls/7/comments')) return { body: [] }
    if (u.includes('/pulls/7'))
      return {
        body: { number: 7, node_id: 'PR_7', state: 'open', draft: false, head: { ref: 'fix', sha: 'abc' }, base: { ref: 'main', sha: 'b' } }
      }
    return { body: {} }
  })
  const route = routesWith(fetchImpl, { writeEnabled: false })('pull/readiness')
  const res = await route.fetch(new Request('http://x/api/dsh-tracker/pull/readiness?platform=github&project=alice/demo&number=7'))
  assert.equal(res.status, 200)
  const value = (await res.json()).value
  assert.equal(value.ready, false)
  assert.ok(value.blockers.includes('review-required'))
  assert.equal(value.mergeable, true)
  assert.equal(value.reviewDecision, 'REVIEW_REQUIRED')
  assert.equal(value.checks.state, 'success')
  assert.equal(value.checks.satisfied, true)
  // Read-only: only GETs and the read-only GraphQL query (GraphQL always uses POST).
  assert.ok(
    calls.every(
      (c) => c.method === 'GET' || (c.method === 'POST' && c.url.endsWith('/graphql') && /^\s*query\b/.test(String(c.body?.query ?? '')))
    ),
    'readiness route is read-only'
  )
  // A checks result for a different SHA must be marked stale and not satisfied.
  const head = { sha: 'abc' }
  const driftFetch = async (url: any) => {
    const u = String(url)
    if (u.includes('/commits/abc/check-runs'))
      return new Response(JSON.stringify({ check_runs: [{ name: 'ci', status: 'completed', conclusion: 'success' }] }), { status: 200 })
    if (u.includes('/commits/abc/status')) {
      // The head moves right after the checks for the old SHA were read: this is the race the
      // route's second getPull detects. Subsequent GET /pulls/7 sees the new head.
      const response = new Response(JSON.stringify({ state: 'success', statuses: [] }), { status: 200 })
      head.sha = 'moved-sha'
      return response
    }
    if (u.includes('/branches/main/protection'))
      return new Response(JSON.stringify({ required_status_checks: { contexts: ['ci'] } }), { status: 200 })
    if (u.endsWith('/graphql'))
      return new Response(
        JSON.stringify({
          data: { repository: { pullRequest: { reviewDecision: 'APPROVED', mergeable: true, mergeStateStatus: 'CLEAN' } } }
        }),
        { status: 200 }
      )
    if (u.includes('/pulls/7'))
      return new Response(
        JSON.stringify({
          number: 7,
          node_id: 'PR_7',
          state: 'open',
          draft: false,
          head: { ref: 'fix', sha: head.sha },
          base: { ref: 'main', sha: 'b' }
        }),
        {
          status: 200
        }
      )
    return new Response(JSON.stringify({}), { status: 200 })
  }
  const staleRoute = routesWith(driftFetch, { writeEnabled: false })('pull/checks')
  const cr = await staleRoute.fetch(new Request('http://x/api/dsh-tracker/pull/checks?platform=github&project=alice/demo&number=7'))
  const cv = (await cr.json()).value
  assert.equal(cv.sha, 'abc')
  assert.equal(cv.stale, true)
  assert.equal(cv.satisfied, false)
  assert.equal(head.sha, 'moved-sha')
})

test('GET /inbox aggregates assigned issues, review requests and failing CI across platforms (read-only)', async () => {
  const { fetchImpl, calls } = mockFetch((rec) => {
    const u = new URL(rec.url)
    if (u.pathname === '/search/issues') {
      const q = u.searchParams.get('q') ?? ''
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
      return {
        body: {
          total_count: 1,
          items: [
            {
              number: 9,
              title: 'CI failed',
              state: 'open',
              repository_url: 'https://api.github.com/repos/alice/demo',
              html_url: 'https://github.com/alice/demo/pull/9',
              pull_request: {}
            }
          ]
        }
      }
    }
    return { body: {} }
  })
  const route = routesWith(fetchImpl, { writeEnabled: false })('inbox')
  const res = await route.fetch(new Request('http://x/api/dsh-tracker/inbox?limit=5'))
  assert.equal(res.status, 200)
  const value = (await res.json()).value
  assert.equal(value.counts.assigned, 1)
  assert.equal(value.counts.reviewRequested, 1)
  assert.equal(value.counts.ciFailing, 1)
  assert.equal(value.counts.total, 3)
  assert.equal(value.buckets.assigned[0].project, 'alice/demo')
  assert.equal(value.buckets.reviewRequested[0].isDraft, true)
  assert.equal(calls.length, 3)
  for (const call of calls) {
    assert.equal(call.method, 'GET')
    assert.equal(new URL(call.url).searchParams.get('per_page'), '5')
  }
  const bad = await route.fetch(new Request('http://x/api/dsh-tracker/inbox?limit=0'))
  assert.equal(bad.status, 400)
})

test('GET /inbox reports Gitee as unsupported without making up entries or sending requests', async () => {
  const { fetchImpl, calls } = mockFetch(() => ({ body: {} }))
  const { routes } = createRoutes({
    ctx: { get: () => null },
    config: {},
    loadAccounts: async () => [{ platform: 'gitee', token: 'g' }],
    fetchImpl
  })
  const route = routes.find((r: any) => r.path.endsWith('/inbox'))!
  const res = await route.fetch(new Request('http://x/api/dsh-tracker/inbox'))
  assert.equal(res.status, 200)
  const value = (await res.json()).value
  assert.equal(value.counts.total, 0)
  assert.ok(value.errors.some((e: any) => e.platform === 'gitee' && e.code === 'unsupported'))
  assert.equal(calls.length, 0)
})
