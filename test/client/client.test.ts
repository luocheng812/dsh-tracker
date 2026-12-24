/** Real React UI tests: the generated client.js is mounted in jsdom against a mocked Host API. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jsonResponse, mountClient, routeTable } from './harness.ts'

const GH = {
  platform: 'github',
  host: 'github.com',
  id: '1',
  path: 'alice/demo',
  webUrl: 'https://github.com/alice/demo',
  defaultBranch: 'main',
  private: false
}
const CAPS = {
  github: {
    issues: ['list', 'detail', 'create', 'update', 'comment', 'comments'],
    milestones: ['list', 'create', 'update', 'delete'],
    pulls: [
      'list',
      'detail',
      'diff',
      'create',
      'comment',
      'comments',
      'review',
      'merge',
      'close',
      'reopen',
      'ready',
      'checks',
      'reviewComments',
      'reviewComment',
      'reviews',
      'readiness'
    ],
    reviewVerdicts: ['approve', 'request_changes', 'comment']
  }
}
const now = '2026-12-20T10:00:00Z'
function issue(over = {}) {
  return {
    id: '1',
    number: 1,
    title: 'Hello issue',
    body: 'Issue body',
    state: 'open',
    labels: [{ name: 'bug' }],
    milestone: null,
    author: { login: 'alice' },
    updatedAt: now,
    commentCount: 1,
    ...over
  }
}
function pull(over = {}) {
  return {
    id: '7',
    number: 7,
    title: 'Fix crash',
    body: 'PR body',
    state: 'open',
    isDraft: false,
    head: { ref: 'fix/crash', sha: 'headsha1' },
    base: { ref: 'main', sha: 'basesha1' },
    author: { login: 'alice' },
    updatedAt: now,
    ...over
  }
}
function status(writeEnabled = false): any {
  return {
    accounts: [{ platform: 'github', host: 'github.com', authenticated: true, login: 'alice' }],
    problems: [],
    policy: { writeEnabled, allowRepos: ['*'] },
    capabilities: CAPS
  }
}
function baseRoutes(writeEnabled = false): Record<string, any> {
  return {
    status: status(writeEnabled),
    projects: { items: [GH] },
    issues: { items: [issue()], page: { nextPage: null, total: null } },
    issue: issue(),
    'issue/comments': {
      items: [{ id: 'c1', body: 'First comment', author: { login: 'bob' }, createdAt: now, webUrl: 'https://example/c1', path: null }],
      page: { nextPage: null, total: null }
    },
    'issue/create': issue({ number: 2, title: 'Created issue' }),
    'issue/update': issue({ title: 'Edited issue', state: 'closed' }),
    'issue/comment': { id: 'c2', htmlUrl: '', createdAt: now },
    milestones: {
      items: [
        {
          id: '3',
          number: 3,
          title: 'v1',
          state: 'open',
          description: 'Milestone desc',
          dueOn: '2026-12-31T00:00:00Z',
          openIssues: 2,
          closedIssues: 1,
          webUrl: ''
        }
      ]
    },
    'milestone/update': { id: '3', number: 3, title: 'v1 edited', state: 'closed' },
    'milestone/create': { id: '4', number: 4, title: 'v2' },
    'milestone/delete': { deleted: true },
    pulls: { items: [pull()], page: { nextPage: null, total: null } },
    pull: pull(),
    'pull/diff': { baseSha: 'basesha1', headSha: 'headsha1', patch: 'diff --git a/x b/x\n+hello' },
    'pull/comments': {
      items: [{ id: 'p1', body: 'PR conversation', author: { login: 'carol' }, createdAt: now, webUrl: '', path: null }],
      page: { nextPage: null, total: null }
    },
    'pull/checks': {
      sha: 'headsha1',
      state: 'success',
      checks: [{ id: 'c1', name: 'ci / build', status: 'completed', conclusion: 'success', url: 'https://ci.example/1' }],
      requiredKnown: true,
      required: ['ci'],
      missing: [],
      satisfied: true,
      stale: false
    },
    'pull/readiness': {
      ready: true,
      uncertain: false,
      blockers: [],
      warnings: [],
      mergeable: true,
      mergeableState: 'clean',
      reviewDecision: 'APPROVED',
      checks: { state: 'success', sha: 'headsha1', satisfied: true, stale: false, requiredKnown: true, required: ['ci'], missing: [] },
      reviews: { total: 1, approved: 1, changesRequested: 0 },
      unresolvedReviewComments: 0
    },
    'pull/reviews': {
      items: [{ id: 'r1', state: 'APPROVED', body: 'LGTM', author: { login: 'carol' }, submittedAt: now }],
      page: { nextPage: null, total: null }
    },
    'pull/review-comments': {
      items: [{ id: 'rc1', body: 'nit on line 9', path: 'src/a.js', line: 9, author: { login: 'carol' }, createdAt: now, resolved: false }],
      page: { nextPage: null, total: null }
    },
    'pull/comment': { id: 'p2', htmlUrl: '', createdAt: now },
    'pull/review': { id: 'r1', state: 'APPROVED' },
    'pull/merge': { merged: true, sha: 'mergesha', message: 'merged' },
    'pull/close': pull({ state: 'closed' }),
    'pull/create': pull({ number: 8, title: 'New PR' })
  }
}
async function openRepo(writeEnabled = false, extra: any = {}) {
  const calls: any[] = []
  const routes = { ...baseRoutes(writeEnabled), ...extra }
  const handler = routeTable(
    new Proxy(routes, {
      get(target: any, prop: any) {
        const value = target[prop]
        if (typeof value === 'function')
          return (q: any, b: any) => {
            calls.push({ route: String(prop), query: q, body: b })
            return value(q, b)
          }
        if (value === undefined) return undefined
        return (q: any, b: any) => {
          calls.push({ route: String(prop), query: q, body: b })
          return value
        }
      }
    })
  )
  const ui = await mountClient()
  ui.setHandler(handler)
  await ui.clickButton('远端 Issue / PR')
  await ui.flush()
  await ui.clickButton('刷新')
  await ui.flush()
  await ui.clickButton('alice/demo')
  await ui.flush()
  return { ui, calls }
}

test('read-only mode hides every write control for issues and shows the read-only note', async () => {
  const { ui, calls } = await openRepo(false)
  try {
    const labels = ui.buttons().map((b: any) => b.textContent.trim())
    assert.equal(labels.includes('新建 Issue'), false)
    assert.match(ui.text(), /只读模式/)
    await ui.clickButton('Hello issue')
    await ui.flush()
    assert.match(ui.text(), /Issue body/)
    assert.match(ui.text(), /First comment/)
    assert.equal(
      ui.buttons().some((b: any) => b.textContent.trim() === '编辑'),
      false
    )
    assert.equal(ui.container.querySelectorAll('textarea').length, 0)
    assert.match(ui.text(), /写操作已关闭/)
    assert.equal(
      calls.some((c) => (c.route || '').includes('comment') && c.body),
      false
    )
  } finally {
    await ui.unmount()
  }
})

test('write mode: create issue and edit it from the detail view', async () => {
  const { ui, calls } = await openRepo(true)
  try {
    await ui.clickButton('新建 Issue')
    const inputs = ui.container.querySelectorAll('.dtr-form .dtr-input')
    const textarea = ui.container.querySelector('.dtr-form .dtr-textarea')
    await ui.setValue(inputs[0], 'A new issue')
    await ui.setValue(textarea, 'Details')
    await ui.setValue(inputs[1], 'bug, p1')
    await ui.setValue(inputs[2], 'alice')
    await ui.setValue(inputs[3], '3')
    await ui.clickButton('创建')
    const create = calls.find((c) => c.route === 'issue/create')
    assert.ok(create, 'POST issue/create was not called')
    assert.deepEqual(create.body, {
      platform: 'github',
      project: 'alice/demo',
      title: 'A new issue',
      body: 'Details',
      labels: ['bug', 'p1'],
      assignee: 'alice',
      milestone: 3
    })
    await ui.clickButton('Hello issue')
    await ui.flush()
    await ui.clickButton('编辑')
    assert.match(ui.text(), /编辑 Issue/)
    const editForm = [...ui.container.querySelectorAll('.dtr-form')].pop()
    const editInputs = editForm.querySelectorAll('.dtr-input')
    await ui.setValue(editInputs[0], 'Edited issue')
    await ui.setSelect(editForm.querySelector('select'), 'closed')
    await ui.clickButton('保存修改')
    const update = calls.find((c) => c.route === 'issue/update')
    assert.ok(update, 'POST issue/update was not called')
    assert.equal(update.body.number, 1)
    assert.equal(update.body.patch.title, 'Edited issue')
    assert.equal(update.body.patch.state, 'closed')
    assert.deepEqual(update.body.patch.labels, ['bug'])
    assert.equal(update.body.patch.assignee, '')
    assert.equal(update.body.patch.milestone, null)
    await ui.flush()
    assert.match(ui.text(), /Edited issue/)
  } finally {
    await ui.unmount()
  }
})

test('issue comments render, page with a load-more button, and posting reloads them', async () => {
  let pageCalls = 0
  const comments = {
    'issue/comments': (q: any) => {
      pageCalls++
      if (q.page === '1')
        return {
          items: [{ id: 'c1', body: 'Page one comment', author: { login: 'bob' }, createdAt: now, webUrl: '', path: null }],
          page: { nextPage: 2, total: null }
        }
      return {
        items: [{ id: 'c2', body: 'Page two comment', author: { login: 'eve' }, createdAt: now, webUrl: '', path: null }],
        page: { nextPage: null, total: null }
      }
    }
  }
  const { ui, calls } = await openRepo(true, comments)
  try {
    await ui.clickButton('Hello issue')
    await ui.flush()
    assert.match(ui.text(), /Page one comment/)
    await ui.clickButton('加载更多评论')
    await ui.flush()
    assert.match(ui.text(), /Page one comment/)
    assert.match(ui.text(), /Page two comment/)
    assert.ok(pageCalls >= 2)
    const textarea = [...ui.container.querySelectorAll('textarea')].pop()
    await ui.setValue(textarea, 'My new comment')
    await ui.clickButton('发表评论')
    const posted = calls.find((c) => c.route === 'issue/comment')
    assert.ok(posted)
    assert.equal(posted.body.body, 'My new comment')
  } finally {
    await ui.unmount()
  }
})

test('milestone edit sends PATCH-equivalent payload including due date and state', async () => {
  const { ui, calls } = await openRepo(true)
  try {
    await ui.clickButton('里程碑')
    await ui.flush()
    assert.match(ui.text(), /Milestone desc/)
    await ui.clickButton('编辑')
    const form = ui.container.querySelector('.dtr-form')
    assert.match(form.textContent, /编辑 Milestone/)
    const inputs = form.querySelectorAll('.dtr-input')
    await ui.setValue(inputs[0], 'v1 edited')
    await ui.setValue(inputs[1], '2026-11-30')
    await ui.setSelect(form.querySelector('select'), 'closed')
    await ui.clickButton('保存修改')
    const update = calls.find((c) => c.route === 'milestone/update')
    assert.ok(update)
    assert.equal(update.body.number, 3)
    assert.deepEqual(update.body.patch, { title: 'v1 edited', dueOn: '2026-11-30', description: 'Milestone desc', state: 'closed' })
  } finally {
    await ui.unmount()
  }
})

test('pull request detail gates actions by state and sends merge safety fields', async () => {
  const { ui, calls } = await openRepo(true)
  try {
    await ui.clickButton('Pull Request')
    await ui.flush()
    await ui.clickButton('Fix crash')
    await ui.flush()
    assert.match(ui.text(), /diff --git/)
    assert.match(ui.text(), /PR conversation/)
    assert.ok(ui.button('批准'))
    assert.ok(ui.button('请求修改'))
    assert.ok(ui.button('合并'))
    assert.ok(ui.button('关闭'))
    assert.equal(ui.button('重新打开'), undefined)
    const checkbox = [...ui.container.querySelectorAll('input[type=checkbox]')].find((c) => c.closest('.dtr-row-actions'))
    await ui.click(checkbox)
    await ui.clickButton('合并')
    const merge = calls.find((c) => c.route === 'pull/merge')
    assert.ok(merge, 'pull/merge was not called')
    assert.equal(merge.body.expectedHeadSha, 'headsha1')
    assert.equal(merge.body.deleteBranch, true)
    assert.equal(merge.body.method, 'merge')
  } finally {
    await ui.unmount()
  }
})

test('closed pull requests can only be reopened; merged pull requests have no write actions', async () => {
  const { ui, calls } = await openRepo(true, {
    pulls: { items: [pull({ state: 'closed', id: '9', number: 9, title: 'Closed PR' })], page: { nextPage: null, total: null } },
    pull: pull({ state: 'closed', id: '9', number: 9, title: 'Closed PR' })
  })
  try {
    await ui.clickButton('Pull Request')
    await ui.flush()
    await ui.clickButton('Closed PR')
    await ui.flush()
    assert.ok(ui.button('重新打开'))
    assert.equal(ui.button('合并'), undefined)
    assert.equal(ui.button('批准'), undefined)
    assert.equal(ui.button('关闭'), undefined)
    await ui.clickButton('重新打开')
    const close = calls.find((c) => c.route === 'pull/close')
    assert.ok(close)
    assert.equal(close.body.reopen, true)
  } finally {
    await ui.unmount()
  }
})

test('merged pull request renders only read-only context', async () => {
  const merged = pull({ state: 'merged', id: '10', number: 10, title: 'Merged PR' })
  const { ui } = await openRepo(true, { pulls: { items: [merged], page: { nextPage: null, total: null } }, pull: merged })
  try {
    await ui.clickButton('Pull Request')
    await ui.flush()
    await ui.clickButton('Merged PR')
    await ui.flush()
    assert.equal(ui.button('合并'), undefined)
    assert.equal(ui.button('批准'), undefined)
    assert.equal(ui.button('关闭'), undefined)
    assert.equal(ui.button('重新打开'), undefined)
    assert.match(ui.text(), /已合并/)
  } finally {
    await ui.unmount()
  }
})

test('pull request create form sends head/base/title/body/draft', async () => {
  const { ui, calls } = await openRepo(true)
  try {
    await ui.clickButton('Pull Request')
    await ui.flush()
    await ui.clickButton('新建 Pull Request')
    const form = ui.container.querySelector('.dtr-form')
    const inputs = form.querySelectorAll('.dtr-input')
    await ui.setValue(inputs[0], 'New PR')
    await ui.setValue(inputs[1], 'feat/x')
    await ui.setValue(inputs[2], 'main')
    await ui.setValue(form.querySelector('textarea'), 'PR body text')
    await ui.click(form.querySelector('input[type=checkbox]'))
    await ui.clickButton('创建')
    const create = calls.find((c) => c.route === 'pull/create')
    assert.ok(create, 'POST pull/create was not called')
    assert.deepEqual(create.body, {
      platform: 'github',
      project: 'alice/demo',
      title: 'New PR',
      head: 'feat/x',
      base: 'main',
      body: 'PR body text',
      draft: true
    })
  } finally {
    await ui.unmount()
  }
})

test('issue list pager requests the next page and disables previous on page one', async () => {
  const pages = {
    issues: (q: any) => ({
      items: [issue({ number: Number(q.page), id: String(q.page), title: 'Page ' + q.page + ' issue' })],
      page: { nextPage: Number(q.page) === 1 ? 2 : null, total: null }
    })
  }
  const { ui, calls } = await openRepo(false, pages)
  try {
    assert.ok(ui.container.querySelector('.dtr-pager'))
    const prev = ui.buttons().find((b: any) => b.textContent.includes('上一页'))
    assert.equal(prev.disabled, true)
    await ui.clickButton('下一页')
    await ui.flush()
    const pageCalls = calls.filter((c) => c.route === 'issues')
    assert.equal(Number(pageCalls.at(-1).query.page), 2)
    assert.match(ui.text(), /Page 2 issue/)
    const prev2 = ui.buttons().find((b: any) => b.textContent.includes('上一页'))
    assert.equal(prev2.disabled, false)
    assert.equal(ui.buttons().find((b: any) => b.textContent.includes('下一页')).disabled, true)
  } finally {
    await ui.unmount()
  }
})

test('English locale renders the localized UI and shows capability-gated create buttons', async () => {
  const { ui } = await openRepo(false)
  await ui.unmount()
  const routes = baseRoutes(true)
  const ui2 = await mountClient({ lang: 'en' })
  try {
    ui2.setHandler(routeTable(routes))
    await ui2.clickButton('Remote issues / PRs')
    await ui2.flush()
    await ui2.clickButton('Refresh')
    await ui2.flush()
    await ui2.clickButton('alice/demo')
    await ui2.flush()
    assert.match(ui2.text(), /Read-only|Writes enabled/)
    assert.ok(ui2.button('New issue'))
    assert.ok(ui2.button('Issues'))
  } finally {
    await ui2.unmount()
  }
})

test('editing a GitHub issue preserves every assignee', async () => {
  const base = baseRoutes(true)
  base.issue = issue({ assignees: [{ login: 'alice' }, { login: 'bob' }] })
  base.issues = { items: [base.issue], page: { nextPage: null, total: null } }
  const { ui, calls } = await openRepo(true, base)
  try {
    await ui.clickButton('Hello issue')
    await ui.flush()
    await ui.clickButton('编辑')
    const form = [...ui.container.querySelectorAll('.dtr-form')].pop()
    const inputs = form.querySelectorAll('.dtr-input')
    assert.equal(inputs[2].value, 'alice, bob')
    await ui.setValue(inputs[0], 'Renamed')
    await ui.clickButton('保存修改')
    const update = calls.find((c) => c.route === 'issue/update')
    assert.equal(update.body.patch.assignee, 'alice, bob')
  } finally {
    await ui.unmount()
  }
})

test('clearing a GitHub milestone due date sends dueOn: null', async () => {
  const { ui, calls } = await openRepo(true)
  try {
    await ui.clickButton('里程碑')
    await ui.flush()
    await ui.clickButton('编辑')
    const form = ui.container.querySelector('.dtr-form')
    await ui.setValue(form.querySelectorAll('.dtr-input')[1], '')
    await ui.clickButton('保存修改')
    const update = calls.find((c) => c.route === 'milestone/update')
    assert.ok(update)
    assert.equal(update.body.patch.dueOn, null)
  } finally {
    await ui.unmount()
  }
})

test('allowRepos mismatch hides write controls for a repo outside the write scope', async () => {
  const base = baseRoutes(true)
  base.status = { ...status(true), policy: { writeEnabled: true, allowRepos: ['other/repo'] } }
  const { ui, calls } = await openRepo(true, base)
  try {
    assert.match(ui.text(), /不在 allowRepos 写白名单/)
    assert.equal(
      ui.buttons().some((b: any) => /新建 Issue|新建 Pull|编辑|删除|合并/.test(b.textContent)),
      false
    )
    assert.equal(ui.container.querySelectorAll('textarea').length, 0)
    assert.equal(calls.filter((c) => c.body).length, 0)
  } finally {
    await ui.unmount()
  }
})

test('partial repository-list failure keeps working repos and shows a note', async () => {
  const base = baseRoutes(false)
  base.projects = { items: [GH], failures: [{ platform: 'gitee', code: 'unauthorized', message: 'token expired' }] }
  const { ui } = await openRepo(false, { projects: base.projects })
  try {
    assert.match(ui.text(), /alice\/demo/)
    assert.match(ui.text(), /部分平台加载仓库失败/)
    assert.match(ui.text(), /Gitee: token expired/)
  } finally {
    await ui.unmount()
  }
})

test('project list offers Load more when the Host reports a next page and appends the result', async () => {
  const base = baseRoutes(false)
  base.projects = { items: [GH], failures: [], page: { number: 1, nextPage: 2 } }
  const handlers: Record<string, any> = {
    ...base,
    'projects?page=2': {
      items: [{ ...GH, id: '2', path: 'alice/second' }],
      failures: [],
      page: { number: 2, nextPage: null }
    }
  }
  const ui = await mountClient()
  try {
    ui.setHandler(async (url: any, init: any) => {
      const u = new URL(url, 'http://localhost/')
      const name = u.pathname.replace(/^.*\/api\/dsh-tracker\//, '')
      const isPage2 = name === 'projects' && u.searchParams.get('page') === '2'
      const result = (isPage2 ? handlers['projects?page=2'] : undefined) ?? handlers[name]
      if (typeof result === 'function')
        return jsonResponse({ ok: true, value: await result(Object.fromEntries(u.searchParams), init.body) })
      if (result === undefined) return jsonResponse({ ok: false, error: { code: 'not_found', message: 'no handler ' + name } }, 404)
      if (result instanceof Response) return result
      return jsonResponse({ ok: true, value: result })
    })
    await ui.clickButton('远端 Issue / PR')
    await ui.flush()
    await ui.clickButton('刷新')
    await ui.flush()
    assert.match(ui.text(), /alice\/demo/)
    assert.ok(ui.button('加载更多仓库'))
    await ui.clickButton('加载更多仓库')
    assert.match(ui.text(), /alice\/second/)
  } finally {
    await ui.unmount()
  }
})

test('a stale local snapshot response does not overwrite a newer refresh result', async () => {
  const ui = await mountClient()
  let calls = 0
  let releaseFirst: any
  const stale = {
    ...LOCAL_SNAP,
    at: '2026-12-23T00:00:00Z',
    counts: { ...LOCAL_SNAP.counts, total: 1 },
    repos: [{ ...LOCAL_SNAP.repos[0], name: 'stale-one', dir: 'D:/Projects/stale-one' }]
  }
  const fresh = {
    ...LOCAL_SNAP,
    at: '2026-12-23T00:01:00Z',
    repos: [{ ...LOCAL_SNAP.repos[0], name: 'fresh-one', dir: 'D:/Projects/fresh-one' }]
  }
  try {
    ui.setHandler(async (url: any, _init: any) => {
      const u = new URL(url, 'http://localhost/')
      const name = u.pathname.replace(/^.*\/api\/dsh-tracker\//, '')
      if (name === 'local') {
        calls++
        if (calls === 1) {
          await new Promise((resolve) => {
            releaseFirst = resolve
          })
          return jsonResponse({ ok: true, value: stale })
        }
        return jsonResponse({ ok: true, value: fresh })
      }
      if (name === 'local/repo') {
        const dir = u.searchParams.get('dir')
        return jsonResponse({ ok: true, value: { ...LOCAL_DETAIL, dir, name: String(dir).slice(String(dir).lastIndexOf('/') + 1) } })
      }
      const result = (baseRoutes(false) as any)[name]
      if (result === undefined) return jsonResponse({ ok: false, error: { code: 'not_found', message: 'no handler ' + name } }, 404)
      return jsonResponse({ ok: true, value: result })
    })
    await ui.flush()
    // First load: start it and let it hang on the upstream snapshot response.
    await ui.clickButton('刷新')
    await ui.flush()
    assert.equal(calls, 1, 'first local snapshot request is in flight')
    // Refresh stays enabled in local mode while the first request is still pending.
    await ui.clickButton('刷新')
    await ui.flush()
    assert.equal(calls, 2, 'refresh must issue a second local snapshot request')
    releaseFirst()
    await ui.flush()
    assert.match(ui.text(), /fresh-one/)
    assert.equal(/stale-one/.test(ui.text()), false, 'the stale first response must not replace the newer snapshot')
  } finally {
    await ui.unmount()
  }
})

test('UI shows dry-run chip when writeEnabled + dryRun policy is on', async () => {
  const base = baseRoutes(true)
  base.status = { ...status(true), policy: { writeEnabled: true, allowRepos: ['*'], dryRun: true } }
  const { ui } = await openRepo(true, base)
  try {
    assert.match(ui.text(), /dry-run/)
  } finally {
    await ui.unmount()
  }
})

const LOCAL_SNAP = {
  at: '2026-12-23T01:00:00Z',
  roots: ['D:/Projects'],
  source: 'config',
  counts: { total: 2, dirty: 1, ahead: 0, noUpstream: 1, noCommits: 0 },
  repos: [
    {
      name: 'dirty-one',
      dir: 'D:/Projects/dirty-one',
      branch: 'main',
      hasCommits: true,
      upstream: 'origin/main',
      ahead: 0,
      behind: 0,
      changed: [{ code: 'M', file: 'README.md' }],
      lastCommit: { sha: 'abc1234', date: '2026-12-22', author: 'alice', subject: 'fix: something' },
      remote: 'git@gitee.com:alice/dirty-one.git',
      slug: 'alice/dirty-one',
      platform: 'gitee'
    },
    {
      name: 'clean-one',
      dir: 'D:/Projects/clean-one',
      branch: 'master',
      hasCommits: true,
      upstream: 'origin/master',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: 'def5678', date: '2026-12-20', author: 'alice', subject: 'docs: readme' },
      remote: '',
      slug: '',
      platform: ''
    }
  ]
}
const LOCAL_DETAIL = {
  ...LOCAL_SNAP.repos[0],
  commits: [{ sha: 'abc1234', date: '2026-12-22', author: 'alice', subject: 'fix: something' }],
  branches: [{ name: 'main', sha: 'abc1234', date: '2026-12-22' }],
  numstat: [{ add: 3, del: 1, file: 'README.md' }],
  unpushed: [],
  stash: 0
}

test('local-first My projects view: real git state, attention-filtered, read-only and defaults to local', async () => {
  const ui = await mountClient()
  ui.setHandler(
    routeTable({
      ...baseRoutes(false),
      local: LOCAL_SNAP,
      'local/repo': (q: any) => ({ ...LOCAL_DETAIL, dir: q.dir, name: q.dir.endsWith('clean-one') ? 'clean-one' : 'dirty-one' })
    })
  )
  try {
    await ui.clickButton('刷新')
    await ui.flush()
    const text = ui.text()
    assert.match(text, /我的项目/)
    assert.match(text, /远端 Issue \/ PR/)
    assert.match(text, /24|本地仓库/)
    assert.match(text, /需要你处理/)
    assert.match(text, /dirty-one/)
    assert.match(text, /未提交 1/)
    assert.match(text, /README\.md/)
    assert.match(text, /fix: something/)
    assert.match(text, /不会 commit \/ push/)
    // clean repo is hidden by the default attention filter and appears under all
    assert.equal(text.includes('clean-one'), false)
    await ui.clickButton('全部 2')
    await ui.flush()
    assert.match(ui.text(), /clean-one/)
    await ui.clickButton('clean-one')
    await ui.flush()
    assert.match(ui.text(), /docs: readme/)
  } finally {
    await ui.unmount()
  }
})

test('local-first view shows a helpful empty state with settings hint and no write controls', async () => {
  const empty = { at: 'now', roots: [], source: 'none', counts: { total: 0, dirty: 0, ahead: 0, noUpstream: 0, noCommits: 0 }, repos: [] }
  const ui = await mountClient()
  ui.setHandler(routeTable({ ...baseRoutes(false), local: empty }))
  try {
    await ui.clickButton('刷新')
    await ui.flush()
    assert.match(ui.text(), /还没有发现本地 git 仓库/)
    assert.match(ui.text(), /localRoots/)
    assert.equal(
      ui.buttons().some((b: any) => /新建 Issue|推送|提交/.test(b.textContent)),
      false
    )
  } finally {
    await ui.unmount()
  }
})

test('local-first load does not contact GitHub/Gitee until the remote tab is opened', async () => {
  const ui = await mountClient()
  ui.setHandler(
    routeTable({
      ...baseRoutes(false),
      local: LOCAL_SNAP,
      'local/repo': (q: any) => ({ ...LOCAL_DETAIL, dir: q.dir, name: 'dirty-one' })
    })
  )
  try {
    await ui.flush()
    const urls = ui.fetchCalls.map((c: any) => c.url)
    assert.ok(urls.some((u: any) => u.includes('api/dsh-tracker/local')))
    assert.equal(
      urls.some((u: any) => /api\/dsh-tracker\/(status|projects)/.test(u)),
      false,
      'mount in local mode must stay offline: ' + urls.join(', ')
    )
    await ui.clickButton('远端 Issue / PR')
    await ui.flush()
    const after = ui.fetchCalls.map((c: any) => c.url)
    assert.ok(after.some((u: any) => u.includes('api/dsh-tracker/status')))
    assert.ok(after.some((u: any) => u.includes('api/dsh-tracker/projects')))
  } finally {
    await ui.unmount()
  }
})

test('查看远端 Issue / PR from a local repo opens remote mode and selects that repo once projects load', async () => {
  const snap = {
    ...LOCAL_SNAP,
    counts: { total: 1, dirty: 1, ahead: 0, noUpstream: 0, noCommits: 0 },
    repos: [{ ...LOCAL_SNAP.repos[0], slug: 'alice/demo', platform: 'github', remote: 'https://github.com/alice/demo.git' }]
  }
  const ui = await mountClient()
  ui.setHandler(
    routeTable({ ...baseRoutes(false), local: snap, 'local/repo': (q: any) => ({ ...LOCAL_DETAIL, ...snap.repos[0], dir: q.dir }) })
  )
  try {
    await ui.clickButton('刷新')
    await ui.flush()
    await ui.flush()
    await ui.clickButton('查看远端 Issue / PR')
    await ui.flush()
    await ui.flush()
    assert.match(ui.text(), /alice\/demo/)
    assert.match(ui.text(), /Hello issue/)
    const urls = ui.fetchCalls.map((c: any) => c.url)
    assert.ok(urls.some((u: any) => u.includes('api/dsh-tracker/issues')))
  } finally {
    await ui.unmount()
  }
})

test('mounting the hub in local mode only fetches local endpoints', async () => {
  const ui = await mountClient()
  ui.setHandler(routeTable({ ...baseRoutes(false), local: LOCAL_SNAP, 'local/repo': (q: any) => ({ ...LOCAL_DETAIL, dir: q.dir }) }))
  try {
    await ui.flush()
    const urls = ui.fetchCalls.map((c: any) => c.url)
    assert.ok(urls.includes('api/dsh-tracker/local'))
    assert.equal(
      urls.some((u: any) => /api\/dsh-tracker\/(status|projects|issues|pulls|milestones)/.test(u)),
      false
    )
  } finally {
    await ui.unmount()
  }
})

test('a failed remote load replaces the loading placeholder with a retry hint', async () => {
  const ui = await mountClient()
  ui.setHandler(async (url: any) => {
    if (String(url).endsWith('/local')) return jsonResponse({ ok: true, value: LOCAL_SNAP })
    return jsonResponse({ ok: false, error: { code: 'unavailable', message: 'boom network' } }, 500)
  })
  try {
    await ui.flush()
    await ui.clickButton('远端 Issue / PR')
    await ui.flush()
    assert.match(ui.text(), /boom network/)
    assert.equal(ui.text().includes('读取中'), false)
    assert.match(ui.text(), /仓库列表加载失败/)
  } finally {
    await ui.unmount()
  }
})

test('pull detail shows CI checks, submitted reviews and inline review comments', async () => {
  const { ui, calls } = await openRepo(false)
  try {
    await ui.clickButton('Pull Request')
    await ui.flush()
    await ui.clickButton('Fix crash')
    await ui.flush()
    const t = ui.text()
    assert.match(t, /CI 检查/)
    assert.match(t, /ci \/ build/)
    assert.match(t, /通过/)
    assert.match(t, /已提交的评审/)
    assert.match(t, /LGTM/)
    assert.match(t, /行内评审评论/)
    assert.match(t, /nit on line 9/)
    assert.match(t, /src\/a\.js : 9/)
    assert.equal(ui.button('发表行内评论'), undefined)
    assert.ok(calls.some((c) => c.route === 'pull/checks'))
    assert.ok(calls.some((c) => c.route === 'pull/review-comments'))
  } finally {
    await ui.unmount()
  }
})

test('write mode can post a GitHub inline review comment with line/path', async () => {
  const { ui, calls } = await openRepo(true, { 'pull/review-comment': { id: 'rc2', body: 'new', path: 'src/b.js', line: 12 } })
  try {
    await ui.clickButton('Pull Request')
    await ui.flush()
    await ui.clickButton('Fix crash')
    await ui.flush()
    const pathInput = [...ui.container.querySelectorAll('.dtr-inline-form input')][0]
    const lineInput = [...ui.container.querySelectorAll('.dtr-inline-form input')][1]
    const area = ui.container.querySelector('.dtr-inline-form textarea')
    await ui.setValue(pathInput, 'src/b.js')
    await ui.setValue(lineInput, '12')
    await ui.setValue(area, 'please fix this')
    await ui.clickButton('发表行内评论')
    await ui.flush()
    const post = calls.find((c) => c.route === 'pull/review-comment')
    assert.ok(post, 'POST pull/review-comment expected')
    assert.deepEqual(post.body, {
      platform: 'github',
      project: 'alice/demo',
      number: 7,
      body: 'please fix this',
      path: 'src/b.js',
      line: 12
    })
    assert.match(ui.text(), /行内评论已发表/)
  } finally {
    await ui.unmount()
  }
})

test('tickets mode renders the queue, creates a ticket and shows the worker summary', async () => {
  const ui = await mountClient()
  const ticket = {
    id: 'tkt-abc-123',
    trigger: 'manual',
    platform: 'github',
    project: 'alice/demo',
    number: 5,
    title: 'Fix the demo bug',
    state: 'done',
    attempts: 1,
    summary: 'Implemented the fix in README.md',
    history: [
      { at: now, state: 'queued', note: 'created (manual)' },
      { at: now, state: 'done', note: 'worker finished' }
    ]
  }
  const calls: any[] = []
  ui.setHandler(async (url: any, init: any) => {
    const u = new URL(url, 'http://localhost/')
    const name = u.pathname.replace(/^.*\/api\/dsh-tracker\//, '')
    calls.push({ name, method: init.method || 'GET', body: init.body })
    if (name === 'tickets')
      return jsonResponse({ ok: true, value: { enabled: true, policy: { enabled: true }, items: [ticket], total: 1 } })
    if (name === 'ticket') return jsonResponse({ ok: true, value: ticket })
    if (name === 'ticket/create') return jsonResponse({ ok: true, value: { ...ticket, id: 'tkt-new-1' } }, 201)
    if (name === 'ticket/poll') return jsonResponse({ ok: true, value: { created: 0 } })
    return jsonResponse({ ok: false, error: { code: 'not_found', message: 'no handler ' + name } }, 404)
  })
  try {
    await ui.clickButton('工单')
    await ui.flush()
    assert.match(ui.text(), /工单队列/)
    assert.match(ui.text(), /Fix the demo bug/)
    await ui.clickButton('Fix the demo bug')
    await ui.flush()
    assert.match(ui.text(), /Worker 总结/)
    assert.match(ui.text(), /Implemented the fix in README\.md/)
    assert.match(ui.text(), /已完成/)
    const titleInput = [...ui.container.querySelectorAll('input.dtr-input')].find((el) => !el.placeholder)
    const projectInput = [...ui.container.querySelectorAll('input[placeholder="owner/repo"]')][0]
    await ui.setValue(projectInput, 'alice/demo')
    await ui.setValue(titleInput, 'New ticket')
    const createButton = ui.buttons().find((b: any) => b.textContent.trim() === '创建工单')
    await ui.click(createButton)
    await ui.flush()
    assert.ok(calls.some((c) => c.name === 'ticket/create' && c.body.title === 'New ticket' && c.body.project === 'alice/demo'))
  } finally {
    await ui.unmount()
  }
})

test('tickets mode shows the disabled notice when ticketsEnabled is false', async () => {
  const ui = await mountClient()
  ui.setHandler(async (url: any) => {
    if (String(url).includes('/tickets'))
      return jsonResponse({ ok: true, value: { enabled: false, policy: { enabled: false }, items: [], total: 0 } })
    return jsonResponse({ ok: true, value: {} })
  })
  try {
    await ui.clickButton('工单')
    await ui.flush()
    assert.match(ui.text(), /工单引擎已关闭/)
  } finally {
    await ui.unmount()
  }
})

test('a running ticket detail auto-refreshes on the 3s timer together with the list', async () => {
  const React = await import('react')
  const ui = await mountClient()
  const ticket = {
    id: 'tkt-run-1',
    trigger: 'manual',
    platform: 'github',
    project: 'alice/demo',
    number: 5,
    title: 'Running ticket',
    state: 'running',
    attempts: 1,
    history: [{ at: now, state: 'running', note: 'worker session starting' }]
  }
  let state = 'running'
  const calls: any[] = []
  const show = () => ({ ...ticket, state, ...(state === 'done' ? { summary: 'All done now', prNumber: 88 } : {}) })
  ui.setHandler(async (url: any) => {
    const u = new URL(url, 'http://localhost/')
    const name = u.pathname.replace(/^.*\/api\/dsh-tracker\//, '')
    if (name === 'tickets') {
      calls.push({ name, at: 'list' })
      return jsonResponse({ ok: true, value: { enabled: true, policy: { enabled: true }, items: [show()], total: 1 } })
    }
    if (name === 'ticket') {
      calls.push({ name, at: 'detail' })
      return jsonResponse({ ok: true, value: show() })
    }
    return jsonResponse({ ok: false, error: { code: 'not_found', message: 'no handler ' + name } }, 404)
  })
  // Capture the 3s interval callback (no real 3s wait) without breaking clearInterval on unmount.
  const intervals: any[] = []
  ui.window.setInterval = function (fn: any, ms: any) {
    intervals.push({ fn, ms })
    return 424242
  }
  try {
    await ui.clickButton('工单')
    await ui.flush()
    await ui.clickButton('Running ticket')
    await ui.flush()
    assert.match(ui.text(), /运行中/)
    const running = intervals.filter((i) => i.ms === 3000)
    assert.equal(running.length, 1, 'exactly one 3s refresh interval while the ticket is running')
    calls.length = 0
    // The worker finishes; the next 3s tick must refresh both the list and the selected detail.
    state = 'done'
    await React.act(async () => {
      running[0].fn()
    })
    await ui.flush()
    assert.ok(
      calls.some((c) => c.name === 'tickets'),
      'timer refreshes the list'
    )
    assert.ok(
      calls.some((c) => c.name === 'ticket'),
      'timer refreshes the selected detail'
    )
    assert.match(ui.text(), /All done now/)
    assert.match(ui.text(), /已完成/)
    // Once done, the interval effect cleans up and no further 3s timer is armed.
    assert.equal(intervals.filter((i) => i.ms === 3000).length, 1)
  } finally {
    await ui.unmount()
  }
})

test('ticket detail request guard: an older response arriving late is ignored after a newer refresh', async () => {
  const React = await import('react')
  const ui = await mountClient()
  const ticket = {
    id: 'tkt-seq-1',
    trigger: 'manual',
    platform: 'github',
    project: 'alice/demo',
    number: 5,
    title: 'Seq ticket',
    state: 'running',
    attempts: 1
  }
  let detailCalls = 0
  let hold: any = null
  ui.setHandler(async (url: any) => {
    const u = new URL(url, 'http://localhost/')
    const name = u.pathname.replace(/^.*\/api\/dsh-tracker\//, '')
    if (name === 'tickets')
      return jsonResponse({ ok: true, value: { enabled: true, policy: { enabled: true }, items: [ticket], total: 1 } })
    if (name === 'ticket') {
      detailCalls++
      // 1st detail (select): running. 2nd (timer): held. 3rd (timer): fresh done.
      if (detailCalls === 1) return jsonResponse({ ok: true, value: ticket })
      if (detailCalls === 2)
        return new Promise((resolve) => {
          hold = () => resolve(jsonResponse({ ok: true, value: { ...ticket, state: 'done', summary: 'STALE detail' } }))
        })
      return jsonResponse({ ok: true, value: { ...ticket, state: 'done', summary: 'FRESH detail' } })
    }
    return jsonResponse({ ok: false, error: { code: 'not_found', message: 'no handler ' + name } }, 404)
  })
  const intervals: any[] = []
  ui.window.setInterval = function (fn: any, ms: any) {
    intervals.push({ fn, ms })
    return 515151
  }
  ui.window.clearInterval = function () {}
  try {
    await ui.clickButton('工单')
    await ui.flush()
    await ui.clickButton('Seq ticket')
    await ui.flush()
    assert.equal(detailCalls, 1)
    assert.equal(intervals.filter((i) => i.ms === 3000).length, 1, 'running detail arms the 3s timer')
    // Timer tick 1: the detail request stays in flight (held).
    await React.act(async () => {
      intervals[0].fn()
    })
    await ui.flush()
    assert.equal(detailCalls, 2)
    assert.ok(hold, 'the older detail response is held back')
    // Timer tick 2: a newer detail arrives first and becomes the visible summary.
    await React.act(async () => {
      intervals[0].fn()
    })
    await ui.flush()
    assert.ok(detailCalls >= 3)
    assert.match(ui.text(), /FRESH detail/)
    // The old response finally arrives: the sequence guard must ignore it.
    await React.act(async () => {
      hold!()
    })
    await ui.flush()
    assert.match(ui.text(), /FRESH detail/)
    assert.doesNotMatch(ui.text(), /STALE detail/)
  } finally {
    await ui.unmount()
  }
})

test('pull detail shows merge-readiness blockers from /pull/readiness read-only', async () => {
  const readiness = {
    ready: false,
    uncertain: false,
    blockers: ['draft', 'checks-required-missing'],
    warnings: ['mergeable-unknown'],
    mergeable: null,
    mergeableState: null,
    reviewDecision: null,
    checks: { state: 'success', sha: 'headsha1', satisfied: false, stale: false, requiredKnown: true, required: ['ci'], missing: ['lint'] },
    reviews: { total: 1, approved: 0, changesRequested: 0 },
    unresolvedReviewComments: 0
  }
  const { ui, calls } = await openRepo(false, { 'pull/readiness': readiness })
  try {
    await ui.clickButton('Pull Request')
    await ui.flush()
    await ui.clickButton('Fix crash')
    await ui.flush()
    const t = ui.text()
    assert.match(t, /合并就绪度/)
    assert.match(t, /还不能合并/)
    assert.match(t, /PR 仍是 draft/)
    assert.match(t, /缺少必需检查/)
    assert.match(t, /mergeable 未知/)
    assert.ok(calls.some((c) => c.route === 'pull/readiness'))
    assert.ok(
      calls.filter((c) => c.route === 'pull/readiness').every((c) => c.body === undefined),
      'readiness is a GET only'
    )
    assert.equal(ui.button('合并'), undefined, 'readiness never offers a merge action in read-only mode')
  } finally {
    await ui.unmount()
  }
})

test('pull detail readiness shows ready state and is available for Gitee using the shared summary', async () => {
  const { ui } = await openRepo(false)
  try {
    await ui.clickButton('Pull Request')
    await ui.flush()
    await ui.clickButton('Fix crash')
    await ui.flush()
    assert.match(ui.text(), /合并就绪度/)
    assert.match(ui.text(), /看起来可以合并/)
  } finally {
    await ui.unmount()
  }
})

test('ticket detail shows the flow stage, next steps and readiness from GET /flow', async () => {
  const ui = await mountClient()
  const ticket = {
    id: 'tkt-flow-1',
    trigger: 'manual',
    platform: 'github',
    project: 'alice/demo',
    number: 5,
    title: 'Flow ticket',
    state: 'done',
    attempts: 1,
    prNumber: 77,
    history: [{ at: now, state: 'done', note: 'worker finished' }]
  }
  const flow = {
    ticketId: 'tkt-flow-1',
    platform: 'github',
    project: 'alice/demo',
    number: '5',
    title: 'Flow ticket',
    state: 'done',
    stage: 'pr-blocked',
    nextSteps: ['阻塞: checks-required-missing', '请用 pull_ready 转 ready'],
    readiness: { ready: false, uncertain: false, blockers: ['checks-required-missing'], warnings: [] },
    ticket: {},
    timeline: []
  }
  const calls: any[] = []
  ui.setHandler(async (url: any) => {
    const u = new URL(url, 'http://localhost/')
    const name = u.pathname.replace(/^.*\/api\/dsh-tracker\//, '')
    calls.push({ name, method: 'GET' })
    if (name === 'tickets')
      return jsonResponse({ ok: true, value: { enabled: true, policy: { enabled: true }, items: [ticket], total: 1 } })
    if (name === 'ticket') return jsonResponse({ ok: true, value: ticket })
    if (name === 'flow') return jsonResponse({ ok: true, value: flow })
    return jsonResponse({ ok: false, error: { code: 'not_found', message: 'no handler ' + name } }, 404)
  })
  try {
    await ui.clickButton('工单')
    await ui.flush()
    await ui.clickButton('Flow ticket')
    await ui.flush()
    const t = ui.text()
    assert.match(t, /Flow 阶段/)
    assert.match(t, /PR 未就绪/)
    assert.match(t, /下一步/)
    assert.match(t, /checks-required-missing/)
    assert.match(t, /请用 pull_ready 转 ready/)
    assert.ok(
      calls.some((c) => c.name === 'flow'),
      'flow loaded for the selected ticket'
    )
  } finally {
    await ui.unmount()
  }
})

test('attention filter follows Host attention needs/reasons; default stays quiet when Host omits the field', async () => {
  const ui = await mountClient()
  const behindOnly = {
    ...LOCAL_SNAP.repos[1],
    name: 'behind-only',
    dir: 'D:/Projects/behind-only',
    behind: 4,
    upstream: 'origin/main',
    changed: [],
    ahead: 0,
    attention: { needs: true, reasons: ['behind'], staleDays: 1 }
  }
  const snap = { ...LOCAL_SNAP, repos: [LOCAL_SNAP.repos[0], behindOnly], counts: { ...LOCAL_SNAP.counts, total: 2, attention: 2 } }
  ui.setHandler(
    routeTable({
      ...baseRoutes(false),
      local: snap,
      'local/repo': (q: any) => ({ ...LOCAL_DETAIL, ...snap.repos.find((r) => r.dir === q.dir) })
    })
  )
  try {
    await ui.clickButton('刷新')
    await ui.flush()
    await ui.flush()
    assert.match(ui.text(), /behind-only/)
    assert.match(ui.text(), /需注意 · 落后上游/)
    assert.match(ui.text(), /包含已开启的规则|含已开启的规则/)
  } finally {
    await ui.unmount()
  }
})

test('a repo flagged only by a Host attention rule (not dirty/ahead) is listed under attention', async () => {
  const ui = await mountClient()
  const stale = {
    ...LOCAL_SNAP.repos[1],
    name: 'stale-only',
    dir: 'D:/Projects/stale-only',
    behind: 0,
    changed: [],
    ahead: 0,
    attention: { needs: true, reasons: ['stale'], staleDays: 90 }
  }
  const snap = { ...LOCAL_SNAP, repos: [stale], counts: { total: 1, dirty: 0, ahead: 0, noUpstream: 0, noCommits: 0, attention: 1 } }
  ui.setHandler(routeTable({ ...baseRoutes(false), local: snap, 'local/repo': (q: any) => ({ ...LOCAL_DETAIL, ...stale, dir: q.dir }) }))
  try {
    await ui.clickButton('刷新')
    await ui.flush()
    await ui.flush()
    assert.match(ui.text(), /久未提交 90 天/)
  } finally {
    await ui.unmount()
  }
})

test('local repo quick actions: copy path (clipboard, no Host write) and open folder via remote.desktopFiles', async () => {
  const opened: any[] = []
  const desktop = {
    async open(request: any) {
      opened.push(request)
      return { ok: true, value: { opened: true } }
    }
  }
  const ui = await mountClient({ remoteDesktop: desktop })
  const writes = () => ui.fetchCalls.filter((c: any) => c.method !== 'GET' || !/api\/dsh-tracker\/local/.test(c.url))
  ui.setHandler(routeTable({ ...baseRoutes(false), local: LOCAL_SNAP, 'local/repo': (q: any) => ({ ...LOCAL_DETAIL, dir: q.dir }) }))
  try {
    await ui.clickButton('刷新')
    await ui.flush()
    await ui.flush()
    const writesBefore = writes().length
    // jsdom has no navigator.clipboard: the fallback puts the path in a textarea and execCommands copy
    const copied = []
    ui.window.document.execCommand = (cmd: any) => {
      copied.push(cmd)
      return true
    }
    await ui.clickButton('复制路径')
    await ui.flush()
    assert.equal(copied.length, 1)
    assert.ok(ui.container.textContent.includes('路径已复制到剪贴板'))
    await ui.clickButton('在文件管理器中打开')
    await ui.flush()
    assert.equal(opened.length, 1)
    assert.equal(opened[0].path, LOCAL_SNAP.repos[0].dir)
    assert.ok(ui.container.textContent.includes('已在文件管理器中打开'))
    assert.equal(writes().length, writesBefore, 'quick actions make no Host writes')
  } finally {
    await ui.unmount()
  }
})

test('open folder reports unsupported when the composition has no desktop opener; page still works', async () => {
  const ui = await mountClient()
  ui.setHandler(routeTable({ ...baseRoutes(false), local: LOCAL_SNAP, 'local/repo': (q: any) => ({ ...LOCAL_DETAIL, dir: q.dir }) }))
  try {
    await ui.clickButton('刷新')
    await ui.flush()
    await ui.flush()
    await ui.clickButton('在文件管理器中打开')
    await ui.flush()
    assert.match(ui.text(), /desktopFiles|没有提供/)
    assert.ok(ui.button('复制路径'), 'copy path remains available without a desktop opener')
  } finally {
    await ui.unmount()
  }
})

test('inbox mode renders assigned, review-requested and failing-CI buckets read-only from GET /inbox', async () => {
  const ui = await mountClient()
  const calls: any[] = []
  const value = {
    generatedAt: '2026-12-24T01:00:00Z',
    counts: { assigned: 1, reviewRequested: 1, ciFailing: 1, total: 3 },
    buckets: {
      assigned: [
        {
          bucket: 'assigned',
          kind: 'issue',
          platform: 'github',
          project: 'alice/demo',
          number: 5,
          title: 'Assigned issue',
          state: 'open',
          isDraft: false,
          author: { login: 'bob' },
          url: 'https://github.com/alice/demo/issues/5',
          updatedAt: now
        }
      ],
      reviewRequested: [
        {
          bucket: 'reviewRequested',
          kind: 'pr',
          platform: 'github',
          project: 'alice/demo',
          number: 7,
          title: 'Review me please',
          state: 'open',
          isDraft: true,
          author: { login: 'carol' },
          url: 'https://github.com/alice/demo/pull/7',
          updatedAt: now
        }
      ],
      ciFailing: [
        {
          bucket: 'ciFailing',
          kind: 'pr',
          platform: 'github',
          project: 'alice/demo',
          number: 9,
          title: 'CI is red',
          state: 'open',
          isDraft: false,
          author: { login: 'alice' },
          url: 'https://github.com/alice/demo/pull/9',
          updatedAt: now
        }
      ]
    },
    errors: []
  }
  ui.setHandler(async (url: any, init: any) => {
    const u = new URL(url, 'http://localhost/')
    const name = u.pathname.replace(/^.*\/api\/dsh-tracker\//, '')
    calls.push({ name, method: init.method || 'GET', body: init.body })
    if (name === 'inbox') return jsonResponse({ ok: true, value })
    return jsonResponse({ ok: true, value: {} })
  })
  try {
    await ui.clickButton('待我处理')
    await ui.flush()
    const text = ui.text()
    assert.match(text, /指给我 \(1\)/)
    assert.match(text, /请我评审 \(1\)/)
    assert.match(text, /我的 PR CI 失败 \(1\)/)
    assert.match(text, /Assigned issue/)
    assert.match(text, /Review me please/)
    assert.match(text, /CI is red/)
    assert.match(text, /只读汇总/)
    assert.match(text, /草稿/)
    const rows = [...ui.container.querySelectorAll('a.dtr-inbox-row')]
    assert.equal(rows.length, 3)
    assert.ok(rows.every((a) => a.getAttribute('target') === '_blank'))
    assert.equal(calls.filter((c) => c.name === 'inbox').length, 1)
    assert.ok(
      calls.every((c) => c.method === 'GET'),
      'inbox must not write'
    )
    // 刷新 re-fetches the inbox.
    await ui.clickButton('刷新')
    await ui.flush()
    assert.equal(calls.filter((c) => c.name === 'inbox').length, 2)
  } finally {
    await ui.unmount()
  }
})

test('inbox mode shows partial-platform errors and an empty state without inventing entries', async () => {
  const ui = await mountClient()
  ui.setHandler(async (url: any) => {
    const u = new URL(url, 'http://localhost/')
    if (u.pathname.endsWith('/inbox'))
      return jsonResponse({
        ok: true,
        value: {
          counts: { assigned: 0, reviewRequested: 0, ciFailing: 0, total: 0 },
          buckets: { assigned: [], reviewRequested: [], ciFailing: [] },
          errors: [{ platform: 'gitee', bucket: 'all', code: 'unsupported', message: 'gitee does not provide a cross-repo inbox' }]
        }
      })
    return jsonResponse({ ok: true, value: {} })
  })
  try {
    await ui.clickButton('待我处理')
    await ui.flush()
    const text = ui.text()
    assert.match(text, /gitee does not provide a cross-repo inbox/)
    assert.equal(ui.container.querySelectorAll('a.dtr-inbox-row').length, 0)
    assert.match(text, /暂无/)
  } finally {
    await ui.unmount()
  }
})

test('local detail links: current branch → PRs and issues are fetched only on demand and rendered as external links', async () => {
  const ui = await mountClient()
  const calls: any[] = []
  const links = {
    dir: 'D:/Projects/dirty-one',
    name: 'dirty-one',
    platform: 'gitee',
    slug: 'alice/dirty-one',
    branch: 'main',
    supported: true,
    pulls: [
      {
        number: 28,
        title: 'inbox PR',
        isDraft: false,
        url: 'https://gitee.com/alice/dirty-one/pulls/28',
        head: 'feat/26-inbox',
        base: 'main',
        updatedAt: '2026-12-24T02:08:45Z'
      }
    ],
    issues: [
      {
        number: 26,
        title: 'inbox issue',
        state: 'closed',
        url: 'https://gitee.com/alice/dirty-one/issues/26',
        updatedAt: '2026-12-24T00:00:00Z'
      }
    ],
    candidateIssueNumbers: [26],
    errors: []
  }
  const table = routeTable({
    ...baseRoutes(false),
    local: LOCAL_SNAP,
    'local/repo': LOCAL_DETAIL,
    'local/links': links
  })
  ui.setHandler(async (url: any, init: any = {}) => {
    const u = new URL(url, 'http://localhost/')
    calls.push({ name: u.pathname.replace(/^.*\/api\/dsh-tracker\//, ''), method: init.method ?? 'GET' })
    return table(url, init)
  })
  try {
    await ui.clickButton('刷新')
    await ui.flush()
    // The detail is shown, the link section is collapsed, and no local/links request has been made.
    assert.match(ui.text(), /当前分支关联/)
    assert.equal(calls.filter((c) => c.name === 'local/links').length, 0)
    await ui.clickButton('查找关联')
    await ui.flush()
    assert.equal(calls.filter((c) => c.name === 'local/links').length, 1)
    const text = ui.text()
    assert.match(text, /关联 PR/)
    assert.match(text, /inbox PR/)
    assert.match(text, /关联 Issue/)
    assert.match(text, /关联 PR\s*1/)
    assert.match(text, /inbox issue/)
    assert.match(text, /feat\/26-inbox → main/)
    const anchors = [...ui.container.querySelectorAll('a.dtr-link-row')]
    assert.equal(anchors.length, 2)
    assert.ok(anchors.every((a) => a.getAttribute('target') === '_blank'))
    assert.ok(anchors.some((a) => a.getAttribute('href') === links.pulls[0].url))
    assert.ok(anchors.some((a) => a.getAttribute('href') === links.issues[0].url))
    assert.ok(
      calls.every((c) => c.method === 'GET'),
      'links must be read-only'
    )
  } finally {
    await ui.unmount()
  }
})

test('local detail links: a missing remote or account shows the error hint without fabricating rows', async () => {
  const ui = await mountClient()
  ui.setHandler(
    routeTable({
      ...baseRoutes(false),
      local: LOCAL_SNAP,
      'local/repo': LOCAL_DETAIL,
      'local/links': {
        dir: 'D:/Projects/dirty-one',
        name: 'dirty-one',
        platform: '',
        slug: '',
        branch: 'main',
        supported: false,
        pulls: [],
        issues: [],
        candidateIssueNumbers: [],
        errors: [{ code: 'no-remote', message: 'this repository has no GitHub/Gitee origin remote' }]
      }
    })
  )
  try {
    await ui.clickButton('刷新')
    await ui.flush()
    await ui.clickButton('查找关联')
    await ui.flush()
    assert.match(ui.text(), /no-remote/)
    assert.equal(ui.container.querySelectorAll('a.dtr-link-row').length, 0)
  } finally {
    await ui.unmount()
  }
})

test('changes strip: first-run hint, digest after baseline, and mark only posts a local cursor', async () => {
  const ui = await mountClient()
  const calls: any[] = []
  let digest: any = {
    firstRun: true,
    since: null,
    baselineAt: '2026-12-24T00:00:00Z',
    items: [],
    counts: { issue: 0, pr: 0, total: 0 },
    errors: [],
    platforms: [{ platform: 'github', since: null }]
  }
  ui.setHandler(async (url: any, init: any) => {
    const u = new URL(url, 'http://localhost/')
    const name = u.pathname.replace(/^.*\/api\/dsh-tracker\//, '')
    calls.push({ name, method: init.method || 'GET', body: init.body })
    if (name === 'changes/mark') {
      digest = {
        firstRun: false,
        since: '2026-12-24T01:00:00Z',
        items: [
          {
            platform: 'github',
            kind: 'pr',
            project: 'alice/demo',
            number: 30,
            title: 'fresh link PR',
            state: 'open',
            url: 'https://github.com/alice/demo/pull/30',
            updatedAt: '2026-12-24T01:30:00Z'
          }
        ],
        counts: { issue: 0, pr: 1, total: 1 },
        errors: [],
        platforms: [{ platform: 'github', since: '2026-12-24T01:00:00Z' }]
      }
      return jsonResponse({ ok: true, value: { platform: 'github', lastSeenAt: '2026-12-24T01:00:00Z' } })
    }
    if (name === 'changes') return jsonResponse({ ok: true, value: digest })
    if (name === 'inbox')
      return jsonResponse({
        ok: true,
        value: {
          counts: { assigned: 0, reviewRequested: 0, ciFailing: 0, total: 0 },
          buckets: { assigned: [], reviewRequested: [], ciFailing: [] },
          errors: []
        }
      })
    return jsonResponse({ ok: true, value: {} })
  })
  try {
    await ui.clickButton('待我处理')
    await ui.flush()
    assert.match(ui.text(), /上次查看以来的变化/)
    assert.match(ui.text(), /还没有基线/)
    await ui.clickButton('标记已查看')
    await ui.flush()
    const post = calls.find((c) => c.name === 'changes/mark')
    assert.ok(post && post.method === 'POST')
    assert.deepEqual(post.body, { platform: 'github' })
    assert.match(ui.text(), /fresh link PR/)
    assert.match(ui.text(), /自 2026-12-24 01:00 以来|自 2026-12-24 01:00/)
    const anchors = [...ui.container.querySelectorAll('a.dtr-link-row')]
    assert.equal(anchors.length, 1)
    assert.equal(anchors[0].getAttribute('href'), 'https://github.com/alice/demo/pull/30')
    assert.equal(anchors[0].getAttribute('target'), '_blank')
    assert.ok(
      calls.filter((c) => c.method === 'POST').every((c) => c.name === 'changes/mark'),
      'only the local cursor may be written'
    )
  } finally {
    await ui.unmount()
  }
})

test('review tab shows the cross-repo milestone progress summary read-only with counts and an overdue badge', async () => {
  const ui = await mountClient()
  const calls: any[] = []
  ui.setHandler(async (url: any, init: any = {}) => {
    const u = new URL(url, 'http://localhost/')
    const name = u.pathname.replace(/^.*\/api\/dsh-tracker\//, '')
    calls.push({ name, method: init.method ?? 'GET' })
    if (name === 'milestones/summary') {
      if (u.searchParams.get('state') === 'closed')
        return jsonResponse({
          ok: true,
          value: {
            counts: { open: 0, closed: 1, overdue: 0, total: 1 },
            items: [
              {
                platform: 'github',
                project: 'o/r',
                number: 2,
                title: 'Closed M',
                state: 'closed',
                dueOn: null,
                openIssues: 0,
                closedIssues: 4,
                total: 4,
                percent: 100,
                overdue: false,
                webUrl: 'https://github.com/o/r/milestone/2'
              }
            ],
            errors: []
          }
        })
      return jsonResponse({
        ok: true,
        value: {
          counts: { open: 1, closed: 0, overdue: 1, total: 1 },
          items: [
            {
              platform: 'github',
              project: 'alice/demo',
              number: 1,
              title: 'Overdue M',
              state: 'open',
              dueOn: '2026-01-01T00:00:00Z',
              openIssues: 2,
              closedIssues: 1,
              total: 3,
              percent: 33,
              overdue: true,
              webUrl: 'https://github.com/alice/demo/milestone/1'
            }
          ],
          errors: [{ platform: 'gitee', project: 'o/r', code: 'unavailable', message: 'gitee down' }]
        }
      })
    }
    return jsonResponse({ ok: true, value: {} })
  })
  try {
    await ui.clickButton('汇总 / 报表')
    await ui.flush()
    const text = ui.text()
    assert.match(text, /里程碑进度汇总/)
    assert.match(text, /Overdue M/)
    assert.match(text, /逾期/)
    assert.match(text, /gitee down/)
    assert.match(text, /只读/)
    const anchors = [...ui.container.querySelectorAll('a.dtr-ms-row-title')]
    assert.equal(anchors.length, 1)
    assert.equal(anchors[0].getAttribute('href'), 'https://github.com/alice/demo/milestone/1')
    assert.equal(anchors[0].getAttribute('target'), '_blank')
    await ui.clickButton('已关闭')
    await ui.flush()
    assert.match(ui.text(), /Closed M/)
    assert.ok(calls.some((c) => c.name === 'milestones/summary'))
    assert.ok(
      calls.every((c) => c.method === 'GET'),
      'milestone progress is read-only'
    )
    await ui.clickButton('刷新')
    await ui.flush()
    assert.ok(calls.filter((c) => c.name === 'milestones/summary').length >= 3)
  } finally {
    await ui.unmount()
  }
})

test('review tab digest: renders the Markdown preview, switches the window and copies via the browser clipboard', async () => {
  const ui = await mountClient()
  const calls: any[] = []
  const writeText: any[] = []
  ui.window.navigator.clipboard = {
    writeText: async (text: any) => {
      writeText.push(text)
    }
  }
  Object.defineProperty(ui.window.navigator, 'clipboard', {
    value: {
      writeText: async (text: any) => {
        writeText.push(text)
      }
    },
    configurable: true
  })
  ui.setHandler(async (url: any, init: any = {}) => {
    const u = new URL(url, 'http://localhost/')
    const name = u.pathname.replace(/^.*\/api\/dsh-tracker\//, '')
    calls.push({ name, method: init.method ?? 'GET' })
    if (name === 'digest') {
      const days = Number(u.searchParams.get('days') || 7)
      return jsonResponse({
        ok: true,
        value: {
          days,
          since: '2026-12-17',
          until: '2026-12-24',
          counts: { merged: 1, closedIssues: 0, openedPullRequests: 0, openedIssues: 1, total: 2 },
          sections: {
            merged: [
              {
                kind: 'pr',
                platform: 'github',
                project: 'alice/demo',
                number: 7,
                title: 'merged PR',
                url: 'https://github.com/alice/demo/pull/7'
              }
            ],
            closedIssues: [],
            openedPullRequests: [],
            openedIssues: [
              {
                kind: 'issue',
                platform: 'github',
                project: 'alice/demo',
                number: 8,
                title: 'new issue',
                url: 'https://github.com/alice/demo/issues/8'
              }
            ]
          },
          errors: [
            { platform: 'gitee', section: 'all', code: 'unsupported', message: 'gitee does not provide a cross-repo activity digest' }
          ],
          markdown: '# 周报 / 站会摘要（2026-12-17 → 2026-12-24，' + days + ' 天）\n\n## 已合并 PR (1)\n- github:alice/demo !7 merged PR'
        }
      })
    }
    if (name === 'milestones/summary')
      return jsonResponse({ ok: true, value: { counts: { open: 0, closed: 0, overdue: 0, total: 0 }, items: [], errors: [] } })
    return jsonResponse({ ok: true, value: {} })
  })
  try {
    await ui.clickButton('汇总 / 报表')
    await ui.flush()
    const preview = [...ui.container.querySelectorAll('textarea.dtr-digest-md')][0]
    assert.ok(preview, 'digest preview textarea expected')
    assert.equal(preview.value.includes('周报 / 站会摘要'), true)
    assert.equal(preview.value.includes('merged PR'), true)
    assert.equal(preview.readOnly, true)
    assert.match(ui.text(), /gitee does not provide a cross-repo activity digest/)
    await ui.clickButton('复制 Markdown')
    await ui.flush()
    assert.equal(writeText.length, 1)
    assert.equal(writeText[0], preview.value)
    assert.match(ui.text(), /已复制/)
    await ui.clickButton('14 天')
    await ui.flush()
    assert.ok(calls.some((c) => c.name === 'digest' && c.method === 'GET'))
    assert.equal([...ui.container.querySelectorAll('textarea.dtr-digest-md')][0].value.includes('14 天'), true)
    assert.ok(
      calls.every((c) => c.method === 'GET'),
      'digest is read-only; copy is browser-clipboard only'
    )
  } finally {
    await ui.unmount()
  }
})

test('local prefs: pin sorts first, ignoring hides the repo until Show ignored, and a group filter narrows the list', async () => {
  const ui = await mountClient()
  const calls: any[] = []
  let prefs = { repos: {} }
  const snap = {
    ...LOCAL_SNAP,
    counts: { ...LOCAL_SNAP.counts, total: 2 },
    repos: LOCAL_SNAP.repos.map((r) => ({ ...r }))
  }
  ui.setHandler(async (url: any, init: any = {}) => {
    const u = new URL(url, 'http://localhost/')
    const name = u.pathname.replace(/^.*\/api\/dsh-tracker\//, '')
    calls.push({ name, method: init.method || 'GET', body: init.body })
    if (name === 'local') return jsonResponse({ ok: true, value: snap })
    if (name === 'local/repo') {
      const dir = u.searchParams.get('dir')
      const src = snap.repos.find((r) => r.dir === dir) || snap.repos[0]
      return jsonResponse({ ok: true, value: { ...LOCAL_DETAIL, ...src } })
    }
    if (name === 'local/prefs') {
      if ((init.method || 'GET') === 'POST') {
        const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body
        const cur = (prefs.repos as any)[body.dir] || { pinned: false, group: '', ignored: false }
        prefs = {
          repos: {
            ...prefs.repos,
            [body.dir]: { ...cur, pinned: body.pinned ?? cur.pinned, group: body.group ?? cur.group, ignored: body.ignored ?? cur.ignored }
          }
        }
        return jsonResponse({ ok: true, value: { dir: body.dir, pref: (prefs.repos as any)[body.dir], repos: prefs.repos } })
      }
      return jsonResponse({ ok: true, value: { repos: prefs.repos } })
    }
    if (name === 'local/links') return jsonResponse({ ok: true, value: { supported: false, pulls: [], issues: [], errors: [] } })
    return jsonResponse({ ok: true, value: {} })
  })
  try {
    await ui.clickButton('刷新')
    await ui.flush()
    // dirty-one is auto-selected (attention) — switch to clean-one and pin it.
    await ui.clickButton('全部 2')
    await ui.flush()
    await ui.clickButton('clean-one')
    await ui.flush()
    await ui.clickButton('置顶')
    await ui.flush()
    const post = calls.find((c) => c.name === 'local/prefs' && c.method === 'POST')
    assert.deepEqual(post.body, { dir: 'D:/Projects/clean-one', pinned: true })
    const names = [...ui.container.querySelectorAll('.dtr-lrepo-name')].map((el) => el.textContent)
    assert.equal(names[0], 'clean-one', 'pinned repo sorts first')
    // clickButton matches substrings, so pick the exact '忽略' button (not the '显示已忽略' filter).
    await ui.click(ui.buttons().find((b: any) => b.textContent.trim() === '忽略'))
    await ui.flush()
    assert.equal(ui.container.querySelectorAll('.dtr-lrepo-name').length, 1)
    await ui.clickButton('显示已忽略')
    await ui.flush()
    assert.equal(ui.container.querySelectorAll('.dtr-lrepo-name').length, 2)
    // Group filter: assign clean-one to group 'work' via the detail input.
    const groupInput = [...ui.container.querySelectorAll('input.dtr-prefs-group')][0]
    await ui.setValue(groupInput, 'work')
    await ui.clickButton('保存')
    await ui.flush()
    await ui.clickButton('work')
    await ui.flush()
    const visibleNames = [...ui.container.querySelectorAll('.dtr-lrepo-name')].map((el) => el.textContent)
    assert.deepEqual(visibleNames, ['clean-one'])
  } finally {
    await ui.unmount()
  }
})

const GF = {
  platform: 'gongfeng',
  host: 'git.woa.com',
  id: '2',
  path: 'team/app',
  webUrl: 'https://git.woa.com/team/app',
  defaultBranch: 'main',
  private: false
}
const GITEE = {
  platform: 'gitee',
  host: 'gitee.com',
  id: '3',
  path: 'team/gee',
  webUrl: 'https://gitee.com/team/gee',
  defaultBranch: 'master',
  private: false
}
const GF_CAPS = {
  issues: ['list', 'detail', 'create', 'update', 'comment', 'comments'],
  milestones: ['list', 'create', 'update', 'delete'],
  pulls: ['list', 'detail', 'diff', 'create', 'comment', 'comments', 'review', 'merge', 'close', 'reopen', 'checks', 'readiness'],
  reviewVerdicts: ['approve', 'request_changes', 'deny', 'comment']
}
const GITEE_CAPS = {
  issues: ['list', 'detail', 'create', 'update', 'comment', 'comments'],
  milestones: ['list', 'create', 'update', 'delete', 'dueRequired'],
  pulls: [
    'list',
    'detail',
    'diff',
    'create',
    'comment',
    'comments',
    'review',
    'merge',
    'close',
    'reopen',
    'checks',
    'reviewComments',
    'reviewComment',
    'readiness'
  ],
  reviewVerdicts: ['force']
}

function mountApi(ui: any, routes: any, calls: any[]) {
  ui.setHandler(async (url: any, init: any = {}) => {
    const u = new URL(url, 'http://localhost/')
    const name = u.pathname.replace(/^.*\/api\/dsh-tracker\//, '')
    const method = init.method ?? 'GET'
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body
    const call = { route: name, method, query: Object.fromEntries(u.searchParams), body }
    calls.push(call)
    const val = routes[name]
    if (typeof val === 'function') return jsonResponse({ ok: true, value: await val(call.query, body) })
    return jsonResponse({ ok: true, value: val ?? { items: [], page: { nextPage: null, total: null } } })
  })
}

async function openProject(routes: any, path: string, calls: any[]) {
  const ui = await mountClient()
  mountApi(ui, routes, calls)
  await ui.clickButton('远端 Issue / PR')
  await ui.flush()
  await ui.clickButton('刷新')
  await ui.flush()
  await ui.clickButton(path)
  await ui.flush()
  return ui
}

test('platform filter lists every platform from PLATFORM_IDS (GitHub/Gitee/工蜂) and filters projects', async () => {
  const base = baseRoutes(false)
  base.projects = { items: [GH, GF], page: { nextPage: null, total: null } }
  const calls: any[] = []
  const ui = await mountClient()
  mountApi(ui, base, calls)
  try {
    await ui.clickButton('远端 Issue / PR')
    await ui.flush()
    await ui.clickButton('刷新')
    await ui.flush()
    assert.ok(ui.button('工蜂'))
    assert.ok(ui.button('Gitee'))
    await ui.clickButton('工蜂')
    await ui.flush()
    const rows = [...ui.container.querySelectorAll('.dtr-repo')]
    assert.equal(rows.length, 1)
    assert.match(rows[0].textContent, /team\/app/)
    assert.match(rows[0].textContent, /工蜂/)
    await ui.clickButton('Gitee')
    await ui.flush()
    assert.equal(ui.container.querySelectorAll('.dtr-repo').length, 0)
  } finally {
    await ui.unmount()
  }
})

test('gongfeng pull detail uses capability-gated routes and the display number for requests', async () => {
  const base: any = baseRoutes(false)
  base.projects = { items: [GF], page: { nextPage: null, total: null } }
  base.status = { ...status(false), capabilities: { ...CAPS, gongfeng: GF_CAPS } }
  base.pulls = { items: [pull({ id: '7001', number: 7, title: 'GF pull' })], page: { nextPage: null, total: null } }
  base.pull = pull({ id: '7001', number: 7, title: 'GF pull' })
  const calls: any[] = []
  const ui = await openProject(base, 'team/app', calls)
  try {
    assert.match(ui.text(), /工蜂/)
    await ui.clickButton('Pull Request')
    await ui.flush()
    await ui.clickButton('GF pull')
    await ui.flush()
    const pd = calls.find((c) => c.route === 'pull')
    assert.equal(pd.query.number, '7')
    assert.ok(calls.some((c) => c.route === 'pull/checks'))
    assert.ok(calls.some((c) => c.route === 'pull/readiness'))
    assert.equal(
      calls.some((c) => c.route === 'pull/review-comments' || c.route === 'pull/reviews'),
      false
    )
  } finally {
    await ui.unmount()
  }
})

test('review verdict buttons come from caps.reviewVerdicts and the gongfeng body is sent', async () => {
  const base: any = baseRoutes(true)
  base.projects = { items: [GF], page: { nextPage: null, total: null } }
  base.status = { ...status(true), capabilities: { ...CAPS, gongfeng: GF_CAPS } }
  base.pulls = { items: [pull({ id: '7001', number: 7, title: 'GF pull' })], page: { nextPage: null, total: null } }
  base.pull = pull({ id: '7001', number: 7, title: 'GF pull' })
  base['pull/review'] = { id: 'r1', state: 'approved' }
  const calls: any[] = []
  const ui = await openProject(base, 'team/app', calls)
  try {
    await ui.clickButton('Pull Request')
    await ui.flush()
    await ui.clickButton('GF pull')
    await ui.flush()
    assert.ok(ui.button('批准'))
    assert.ok(ui.button('请求修改'))
    assert.ok(ui.button('拒绝'))
    assert.ok(ui.button('评审意见'))
    assert.equal(ui.button('强制审查通过'), undefined)
    const area = ui.container.querySelector('.dtr-action-panel textarea')
    await ui.setValue(area, 'please address')
    await ui.clickButton('请求修改')
    await ui.flush()
    const review = calls.find((c) => c.route === 'pull/review' && c.method === 'POST')
    assert.ok(review, 'POST pull/review expected')
    assert.equal(review.body.verdict, 'request_changes')
    assert.equal(review.body.body, 'please address')
    assert.equal(review.body.force, false)
  } finally {
    await ui.unmount()
  }
})

test('gitee review verdicts come from caps.reviewVerdicts (only force)', async () => {
  const base: any = baseRoutes(true)
  base.projects = { items: [GITEE], page: { nextPage: null, total: null } }
  base.status = { ...status(true), capabilities: { ...CAPS, gitee: GITEE_CAPS } }
  base.pulls = { items: [pull({ id: '44', number: 44, title: 'Gitee pull' })], page: { nextPage: null, total: null } }
  base.pull = pull({ id: '44', number: 44, title: 'Gitee pull' })
  base['pull/review'] = { id: '44:force', state: 'FORCED' }
  const calls: any[] = []
  const ui = await openProject(base, 'team/gee', calls)
  try {
    await ui.clickButton('Pull Request')
    await ui.flush()
    await ui.clickButton('Gitee pull')
    await ui.flush()
    assert.ok(ui.button('强制审查通过'))
    assert.equal(ui.button('批准'), undefined)
    assert.equal(ui.button('请求修改'), undefined)
    await ui.clickButton('强制审查通过')
    await ui.flush()
    const review = calls.find((c) => c.route === 'pull/review' && c.method === 'POST')
    assert.ok(review)
    assert.equal(review.body.verdict, 'force')
    assert.equal(review.body.force, true)
    assert.equal(review.body.body, '')
  } finally {
    await ui.unmount()
  }
})

test('milestone due requirement follows caps.milestones.dueRequired instead of the platform name', async () => {
  // gongfeng without dueRequired: empty due date is allowed
  const gfRoutes: any = baseRoutes(true)
  gfRoutes.projects = { items: [GF], page: { nextPage: null, total: null } }
  gfRoutes.status = { ...status(true), capabilities: { ...CAPS, gongfeng: GF_CAPS } }
  const gfCalls: any[] = []
  const gfUi = await openProject(gfRoutes, 'team/app', gfCalls)
  try {
    await gfUi.clickButton('里程碑')
    await gfUi.flush()
    await gfUi.clickButton('新建 Milestone')
    const inputs = gfUi.container.querySelector('.dtr-form').querySelectorAll('.dtr-input')
    await gfUi.setValue(inputs[0], 'v9')
    await gfUi.clickButton('创建')
    await gfUi.flush()
    assert.ok(gfCalls.some((c) => c.route === 'milestone/create' && c.body.title === 'v9' && c.body.dueOn === undefined))
  } finally {
    await gfUi.unmount()
  }
  // gitee with dueRequired: empty due date is rejected
  const geeRoutes: any = baseRoutes(true)
  geeRoutes.projects = { items: [GITEE], page: { nextPage: null, total: null } }
  geeRoutes.status = { ...status(true), capabilities: { ...CAPS, gitee: GITEE_CAPS } }
  const geeCalls: any[] = []
  const geeUi = await openProject(geeRoutes, 'team/gee', geeCalls)
  try {
    await geeUi.clickButton('里程碑')
    await geeUi.flush()
    await geeUi.clickButton('新建 Milestone')
    const inputs = geeUi.container.querySelector('.dtr-form').querySelectorAll('.dtr-input')
    await geeUi.setValue(inputs[0], 'v9')
    await geeUi.clickButton('创建')
    await geeUi.flush()
    assert.equal(
      geeCalls.some((c) => c.route === 'milestone/create'),
      false
    )
    assert.match(geeUi.text(), /必须填写截止日期/)
  } finally {
    await geeUi.unmount()
  }
})

test('inline review comment locator follows capabilities: gitee sends position', async () => {
  const base: any = baseRoutes(true)
  base.projects = { items: [GITEE], page: { nextPage: null, total: null } }
  base.status = { ...status(true), capabilities: { ...CAPS, gitee: GITEE_CAPS } }
  base.pulls = { items: [pull({ id: '44', number: 44, title: 'Gitee pull' })], page: { nextPage: null, total: null } }
  base.pull = pull({ id: '44', number: 44, title: 'Gitee pull' })
  base['pull/review-comment'] = { id: 'rc9', body: 'ok' }
  const calls: any[] = []
  const ui = await openProject(base, 'team/gee', calls)
  try {
    await ui.clickButton('Pull Request')
    await ui.flush()
    await ui.clickButton('Gitee pull')
    await ui.flush()
    assert.match(ui.text(), /position 是 diff 位置/)
    const inputs = ui.container.querySelectorAll('.dtr-inline-form input')
    const area = ui.container.querySelector('.dtr-inline-form textarea')
    await ui.setValue(inputs[0], 'src/a.js')
    await ui.setValue(inputs[1], '3')
    await ui.setValue(area, 'diff position comment')
    await ui.clickButton('发表行内评论')
    await ui.flush()
    const post = calls.find((c) => c.route === 'pull/review-comment' && c.method === 'POST')
    assert.ok(post, 'POST pull/review-comment expected')
    assert.equal(post.body.position, 3)
    assert.equal(post.body.line, undefined)
    assert.equal(post.body.path, 'src/a.js')
  } finally {
    await ui.unmount()
  }
})

test('official locale service owns the dictionaries, namespace and active locale', async () => {
  const ui = await mountClient({ localeTag: 'en' })
  try {
    const main = ui.registrationOptions.main
    assert.equal(main.locale, 'dshTracker', 'main page declares the official locale namespace')
    assert.equal(ui.registrationOptions['sidebar.panellist'].locale, 'dshTracker')
    assert.equal(ui.registrationOptions['settings.section'].locale, 'dshTracker')
    assert.ok(ui.text().includes('Remote issues / PRs') || ui.text().includes('Refresh'), 'English dictionary resolves through locale.bind')
    assert.ok(!ui.text().includes('远端 Issue / PR'), 'Chinese copy is absent while the DSH locale is English')
  } finally {
    await ui.unmount()
  }
})

test('milestones is a first-class tab; Reports explains it is read-only statistics', async () => {
  const ui = await mountClient()
  try {
    assert.ok(ui.button('里程碑'), 'Milestones must be a first-class tab')
    assert.ok(ui.button('汇总 / 报表'), 'Review is renamed to Reports')
    assert.ok(!ui.button('复盘'))
    await ui.clickButton('汇总 / 报表')
    await ui.flush()
    assert.match(ui.text(), /只读统计报表/)
    assert.match(ui.text(), /不记录回顾结论|不会修改任何远端数据/)
  } finally {
    await ui.unmount()
  }
})

test('remote platform nav separates platforms, shows counts and groups repositories', async () => {
  const base = baseRoutes(false)
  base.projects = { items: [GH, GF], page: { nextPage: null, total: null } }
  const ui = await mountClient()
  mountApi(ui, base, [])
  try {
    await ui.clickButton('远端 Issue / PR')
    await ui.flush()
    await ui.clickButton('刷新')
    await ui.flush()
    const bar = ui.container.querySelector('.dtr-platformbar')
    assert.ok(bar, 'a dedicated platform bar exists')
    assert.equal(bar.getAttribute('role'), 'tablist')
    assert.equal(bar.querySelectorAll('.dtr-platformbtn').length, 4, 'all + three platforms')
    assert.equal(bar.querySelector('.dtr-platformbtn.active').textContent.includes('全部平台'), true)
    // Each button carries its own platform count, so platforms no longer squeeze into one chip row.
    assert.match(bar.textContent, /GitHub/)
    assert.match(bar.textContent, /Gitee/)
    assert.match(bar.textContent, /工蜂/)
    assert.equal(ui.container.querySelectorAll('.dtr-repogroup').length, 2, 'repositories are grouped by platform')
    assert.match(ui.container.querySelector('.dtr-repogroup-head').textContent, /GitHub/)
    // Account status chips stay compact; login moved to the title attribute.
    const chip = ui.container.querySelector('.dtr-chip.ok')
    assert.ok(chip)
    assert.match(chip.getAttribute('title') || '', /alice/)
    assert.equal(chip.textContent.includes('alice'), false)
    // The old in-card platform segmented control is gone.
    assert.equal(ui.container.querySelector('.dtr-repos-card .dtr-tabs'), null)
    await ui.clickButton('工蜂')
    await ui.flush()
    assert.equal(ui.container.querySelectorAll('.dtr-repogroup').length, 1)
    assert.equal(ui.container.querySelectorAll('.dtr-repo').length, 1)
  } finally {
    await ui.unmount()
  }
})

test('milestone has one entry: the first-class tab, not a nested remote tab', async () => {
  const base = baseRoutes(false)
  const ui = await mountClient()
  mountApi(ui, base, [])
  try {
    await ui.clickButton('远端 Issue / PR')
    await ui.flush()
    await ui.clickButton('刷新')
    await ui.flush()
    await ui.clickButton('alice/demo')
    await ui.flush()
    const tabs = ui.container.querySelector('.dtr-tabs')
    assert.ok(tabs)
    assert.equal(tabs.querySelectorAll('.dtr-tab').length, 2, 'only Issues and Pull Requests remain')
    assert.equal(tabs.textContent.includes('Milestone'), false)
    assert.match(ui.text(), /到一级页签「里程碑」/)
    assert.equal(ui.container.querySelectorAll('.dtr-ms-card').length, 0, 'no milestone list in the remote tab')
    await ui.clickButton('里程碑')
    await ui.flush()
    assert.ok(ui.container.querySelector('.dtr-ms-card') || ui.text().includes('Milestone'), 'the first-class tab owns the milestone view')
  } finally {
    await ui.unmount()
  }
})

test('first-class navigation is visually grouped into three zones', async () => {
  const ui = await mountClient()
  try {
    const bar = ui.container.querySelector('.dtr-modebar')
    assert.equal(bar.getAttribute('aria-label'), '主导航：工作区 / 协作 / 洞察')
    assert.equal(bar.querySelectorAll('.dtr-modebtn-workspace').length, 3)
    assert.equal(bar.querySelectorAll('.dtr-modebtn-collab').length, 2)
    assert.equal(bar.querySelectorAll('.dtr-modebtn-insight').length, 1)
    assert.equal(bar.querySelectorAll('.dtr-modebtn').length, 6)
  } finally {
    await ui.unmount()
  }
})
