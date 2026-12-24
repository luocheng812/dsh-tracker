/** Local git scanning: real temp repos, read-only, bounded roots. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  candidateRepos,
  cleanRemote,
  clearScanCache,
  hostOf,
  normalizeRoots,
  parseRemote,
  parseStatus,
  platformOf,
  readRepo,
  readRepoDetail,
  scanRepos,
  slugOf,
  validateRoots
} from '../../src/host/services/localgit.ts'
import { createRoutes } from '../../src/host/routes/index.ts'
import { runTracker } from '../../src/host/tools/index.ts'

function git(dir: string, args: string[]): string {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
}

function makeRepo(root: string, name: string, { commit = true, dirty = false }: { commit?: boolean; dirty?: boolean } = {}): string {
  const dir = path.join(root, name)
  fs.mkdirSync(dir, { recursive: true })
  git(dir, ['init', '-q'])
  git(dir, ['config', 'user.email', 'test@example.com'])
  git(dir, ['config', 'user.name', 'Tester'])
  fs.writeFileSync(path.join(dir, 'README.md'), '# ' + name + '\n')
  if (commit) {
    git(dir, ['add', '.'])
    git(dir, ['commit', '-q', '-m', 'init ' + name])
  }
  if (dirty) fs.writeFileSync(path.join(dir, 'README.md'), '# changed\n')
  return dir
}

test('parseRemote / platformOf / slugOf recognise every configured platform host (https, ssh, scp-like)', () => {
  // Existing behaviour: github + gitee.
  assert.deepEqual(parseRemote('https://github.com/alice/demo.git'), { host: 'github.com', path: 'alice/demo', platform: 'github' })
  assert.deepEqual(parseRemote('git@github.com:alice/demo.git'), { host: 'github.com', path: 'alice/demo', platform: 'github' })
  assert.deepEqual(parseRemote('ssh://git@gitee.com/alice/demo.git'), { host: 'gitee.com', path: 'alice/demo', platform: 'gitee' })
  assert.equal(platformOf('https://gitee.com/a/b'), 'gitee')
  assert.equal(slugOf('https://gitee.com/a/b.git'), 'a/b')
  // New: gongfeng hosts from PLATFORM_META (web host + allowed hosts).
  for (const remote of [
    'https://git.woa.com/team/sub/demo.git',
    'git@git.woa.com:team/sub/demo.git',
    'ssh://git@git.woa.com/team/sub/demo',
    'https://git.code.tencent.com/team/demo.git',
    'git@git.code.tencent.com:team/demo'
  ]) {
    assert.equal(platformOf(remote), 'gongfeng', remote)
    assert.equal(hostOf(remote), remote.includes('git.code.tencent.com') ? 'git.code.tencent.com' : 'git.woa.com', remote)
  }
  assert.equal(slugOf('https://git.woa.com/team/sub/demo.git'), 'team/sub/demo')
  assert.equal(slugOf('git@git.woa.com:team/demo.git'), 'team/demo')
  // Unknown hosts are not claimed by any platform and keep an empty slug.
  assert.deepEqual(parseRemote('https://example.com/alice/demo.git'), { host: 'example.com', path: '', platform: '' })
  assert.equal(platformOf('https://example.com/a/b'), '')
  assert.equal(slugOf('https://example.com/a/b'), '')
  // GitHub/Gitee keep the two-segment rule; Gongfeng accepts nested groups.
  assert.equal(slugOf('https://github.com/alice/demo/extra'), '')
  assert.equal(slugOf('https://git.woa.com/only-one'), '')
  assert.deepEqual(parseRemote(null), { host: '', path: '', platform: '' })
  assert.equal(cleanRemote('https://user:secret@github.com/alice/demo.git'), 'https://github.com/alice/demo.git')
})

test('normalizeRoots / validateRoots accept existing absolute dirs and reject relative paths', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ph-roots-'))
  try {
    assert.deepEqual(normalizeRoots([' ' + root + ' ', root, '', 'rel/dir']), [path.resolve(root)])
    assert.equal(validateRoots([root]).ok, true)
    const bad = validateRoots(['relative/path'])
    assert.equal(bad.ok, false)
    if (!bad.ok) assert.match(bad.message, /absolute/)
    const missing = validateRoots([path.join(root, 'nope')])
    assert.equal(missing.ok, false)
    if (!missing.ok) assert.match(missing.message, /not a directory/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('candidateRepos finds repos at roots and one level below, deduped', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ph-cand-'))
  try {
    makeRepo(root, 'one')
    makeRepo(root, 'two')
    const found = candidateRepos([root])
      .map((p) => path.basename(p))
      .sort()
    assert.deepEqual(found, ['one', 'two'])
    const found2 = candidateRepos([root, path.join(root, 'one')])
      .map((p) => path.basename(p))
      .sort()
    assert.deepEqual(found2, ['one', 'two'])
    // a root that is itself a repository is returned once
    const self = candidateRepos([path.join(root, 'one')]).map((p) => path.basename(p))
    assert.deepEqual(self, ['one'])
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('readRepo reads branch, dirty files, upstream/ahead and last commit without writing', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ph-read-'))
  try {
    const repo = makeRepo(root, 'dirty-repo', { dirty: true })
    git(repo, ['checkout', '-q', '-b', 'feature/demo'])
    const r = await readRepo(repo)
    assert.ok(r)
    assert.equal(r.name, 'dirty-repo')
    assert.equal(r.branch, 'feature/demo')
    assert.equal(r.hasCommits, true)
    assert.equal(r.changed.length, 1)
    assert.match(r.changed[0].code, /M/)
    assert.equal(r.changed[0].file, 'README.md')
    assert.equal(r.lastCommit.subject, 'init dirty-repo')
    assert.equal(r.ahead, 0)
    assert.equal(r.remote, '')
    assert.equal(r.platform, '')
    assert.equal(r.slug, '')
    assert.equal(r.host, '')
    // reading did not change anything
    assert.equal(git(repo, ['status', '--porcelain']).trim(), 'M README.md')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('readRepo reports platform/host/slug for a gongfeng origin remote', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ph-gf-'))
  try {
    const repo = makeRepo(root, 'gf-repo')
    git(repo, ['remote', 'add', 'origin', 'git@git.woa.com:team/sub/demo.git'])
    const r = await readRepo(repo)
    assert.ok(r)
    assert.equal(r.platform, 'gongfeng')
    assert.equal(r.host, 'git.woa.com')
    assert.equal(r.slug, 'team/sub/demo')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('parseStatus handles porcelain v2 branch headers, untracked and ahead counts', () => {
  const text = [
    '# branch.oid 1234567',
    '# branch.head main',
    '# branch.upstream origin/main',
    '# branch.ab +2 -1',
    '1 .M N... 100644 100644 100644 abcdef abcdef README.md',
    '? new-file.txt'
  ].join('\n')
  const st = parseStatus(text)
  assert.equal(st.branch, 'main')
  assert.equal(st.upstream, 'origin/main')
  assert.equal(st.ahead, 2)
  assert.equal(st.behind, 1)
  assert.equal(st.changed.length, 2)
  assert.equal(st.changed[1].code, '??')
  const initial = parseStatus('# branch.oid (initial)\n# branch.head main\n')
  assert.equal(initial.hasCommits, false)
})

test('readRepoDetail lists commits, branches and unpushed commits', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ph-detail-'))
  try {
    const repo = makeRepo(root, 'detail-repo')
    git(repo, ['branch', 'other'])
    const det = await readRepoDetail(repo)
    assert.equal(det.commits.length, 1)
    assert.equal(det.commits[0].subject, 'init detail-repo')
    assert.equal(det.branches.length, 2)
    assert.equal(det.unpushed.length, 0)
    assert.equal(det.stash, 0)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('readRepoDetail reports +/- counts for staged-only modifications as the net HEAD diff', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ph-detail-staged-'))
  try {
    const repo = makeRepo(root, 'staged-repo')
    fs.writeFileSync(path.join(repo, 'README.md'), '# changed\nsecond line\n')
    git(repo, ['add', 'README.md'])
    let det = await readRepoDetail(repo)
    assert.equal(det.numstat.length, 1, 'a staged-only modification must still appear in numstat')
    assert.equal(det.numstat[0].file, 'README.md')
    assert.equal(det.numstat[0].add, 2)
    assert.equal(det.numstat[0].del, 1)
    fs.writeFileSync(path.join(repo, 'README.md'), '# changed\nsecond line\nthird line\n')
    det = await readRepoDetail(repo)
    assert.equal(det.numstat.length, 1)
    assert.equal(det.numstat[0].add, 3)
    assert.equal(det.numstat[0].del, 1)
    git(repo, ['add', 'README.md'])
    fs.writeFileSync(path.join(repo, 'README.md'), '# changed\nsecond line\nthird line v2\n')
    det = await readRepoDetail(repo)
    assert.equal(det.numstat.length, 1)
    assert.equal(det.numstat[0].add, 3)
    assert.equal(det.numstat[0].del, 1)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('scanRepos prefers config localRoots and reports counts; cache can be bypassed', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ph-scan-'))
  try {
    makeRepo(root, 'clean-one')
    makeRepo(root, 'dirty-one', { dirty: true })
    const ctx = { get: () => null }
    const config = { localRoots: [root] }
    clearScanCache()
    const snap = await scanRepos(ctx, config, { force: true })
    assert.equal(snap.source, 'config')
    assert.equal(snap.counts.total, 2)
    assert.equal(snap.counts.dirty, 1)
    assert.equal(snap.repos.length, 2)
    const cached = await scanRepos(ctx, config)
    assert.equal(cached.at, snap.at)
    const forced = await scanRepos(ctx, config, { force: true })
    assert.equal(forced.counts.total, 2)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    clearScanCache()
  }
})

test('scanRepos falls back to DSH workspaceRegistry paths and their parents', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ph-ws-'))
  try {
    makeRepo(root, 'from-workspace')
    const ctx = {
      get: (name: string) => (name === 'workspaceRegistry' ? { list: () => [{ path: path.join(root, 'from-workspace') }] } : null)
    }
    clearScanCache()
    const snap = await scanRepos(ctx, {}, { force: true })
    assert.equal(snap.source, 'workspaces')
    assert.equal(snap.counts.total, 1)
    assert.equal(snap.repos[0].name, 'from-workspace')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    clearScanCache()
  }
})

test('GET /local and /local/repo serve read-only repo data and reject unknown dirs', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ph-routes-'))
  try {
    const repo = makeRepo(root, 'route-repo', { dirty: true })
    clearScanCache()
    const routes = createRoutes({
      ctx: { get: () => null },
      config: { localRoots: [root], stateDir: path.join(root, 'state') },
      loadAccounts: async () => []
    }).routes
    const list = routes.find((r) => r.path === '/api/dsh-tracker/local')
    const one = routes.find((r) => r.path === '/api/dsh-tracker/local/repo')
    assert.ok(list && list.methods.includes('GET'))
    assert.ok(one && one.methods.includes('GET'))
    const res = await list.fetch(new Request('http://x/api/dsh-tracker/local?refresh=1'))
    const body = await res.json()
    assert.equal(body.ok, true)
    assert.equal(body.value.counts.total, 1)
    assert.equal(body.value.repos[0].name, 'route-repo')
    assert.equal(body.value.repos[0].changed.length, 1)
    const detail = await one.fetch(new Request('http://x/api/dsh-tracker/local/repo?dir=' + encodeURIComponent(repo)))
    const dbody = await detail.json()
    assert.equal(dbody.ok, true)
    assert.equal(dbody.value.name, 'route-repo')
    assert.ok(Array.isArray(dbody.value.commits))
    const missing = await one.fetch(
      new Request('http://x/api/dsh-tracker/local/repo?dir=' + encodeURIComponent(path.join(root, '..', 'elsewhere')))
    )
    assert.equal(missing.status, 404)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    clearScanCache()
  }
})

test('localRoots is editable through the settings route and validated', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ph-set-'))
  try {
    const edits: any[] = []
    const editor = {
      async edit(_entry: any, change: any) {
        edits.push(change({}, {}))
      }
    }
    const ctx = {
      get: (name: string) => (name === 'configEditor' ? editor : null),
      fiber: { entry: { id: 'dsh-tracker' } }
    }
    const routes = createRoutes({ ctx, config: { stateDir: path.join(root, 'state') }, loadAccounts: async () => [] }).routes
    const route = routes.find((r) => r.path.endsWith('/settings'))
    assert.ok(route)
    const res = await route.fetch(
      new Request('http://x/api/dsh-tracker/settings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ localRoots: [root, ' ' + root + ' ', 'relative/nope'] })
      })
    )
    assert.equal(res.status, 400)
    assert.equal(edits.length, 0)
    const res2 = await route.fetch(
      new Request('http://x/api/dsh-tracker/settings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ localRoots: [root, ' ' + root + ' '] })
      })
    )
    assert.equal(res2.status, 200)
    assert.deepEqual(edits[0].localRoots, [path.resolve(root)])
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('scanRepos reports ahead and no-upstream accurately against a bare remote', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ph-ahead-'))
  try {
    const bare = path.join(root, 'remote.git')
    fs.mkdirSync(bare)
    git(bare, ['init', '--bare', '-q'])
    const work = path.join(root, 'work')
    fs.mkdirSync(work)
    git(work, ['init', '-q'])
    git(work, ['config', 'user.email', 'test@example.com'])
    git(work, ['config', 'user.name', 'Tester'])
    fs.writeFileSync(path.join(work, 'a.txt'), 'a')
    git(work, ['add', '.'])
    git(work, ['commit', '-q', '-m', 'first'])
    git(work, ['remote', 'add', 'origin', bare])
    git(work, ['push', '-q', '-u', 'origin', 'HEAD'])
    fs.writeFileSync(path.join(work, 'a.txt'), 'b')
    git(work, ['commit', '-q', '-am', 'second'])
    clearScanCache()
    const snap = await scanRepos({ get: () => null }, { localRoots: [root] }, { force: true })
    const repo = snap.repos.find((r) => r.name === 'work')
    assert.ok(repo && repo.upstream)
    assert.equal(repo.ahead, 1)
    assert.equal(repo.behind, 0)
    assert.equal(snap.counts.ahead, 1)
    const det = await readRepoDetail(work)
    assert.equal(det.unpushed.length, 1)
    assert.equal(det.unpushed[0].subject, 'second')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    clearScanCache()
  }
})

test('tracker local actions list repos and a single repo, read-only', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ph-tool-'))
  try {
    makeRepo(root, 'tool-repo')
    clearScanCache()
    const ctx = { get: () => null }
    const out = await runTracker({ action: 'local' }, {}, { ctx, config: { localRoots: [root] } })
    assert.match(out, /本地 git 仓库 \(1\)/)
    assert.match(out, /tool-repo/)
    const one = await runTracker({ action: 'local_repo', dir: path.join(root, 'tool-repo') }, {}, { ctx, config: { localRoots: [root] } })
    assert.match(one, /local tool-repo ·/)
    assert.match(one, /init tool-repo/)
    await assert.rejects(
      () => runTracker({ action: 'local_repo', dir: path.join(root, 'missing') }, {}, { ctx, config: { localRoots: [root] } }),
      /not found/
    )
    await assert.rejects(() => runTracker({ action: 'local_repo' }, {}, { ctx, config: { localRoots: [root] } }), /dir/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    clearScanCache()
  }
})

test('parseStatus collapses porcelain XY pairs to the labels the UI understands', () => {
  const text = [
    '# branch.oid 1234567',
    '# branch.head main',
    '1 .M N... 100644 100644 100644 a b src/worktree.js',
    '1 M. N... 100644 100644 100644 a b src/staged.js',
    '1 MM N... 100644 100644 100644 a b src/both.js',
    '2 R. N... 100644 100644 100644 a b R100 src/new-name.js\tsrc/old-name.js',
    '2 .R N... 100644 100644 100644 a b R100 src/new2.js\tsrc/old2.js',
    '? src/new-file.js',
    'u UU N... 100644 100644 100644 100644 a b c src/conflict.js'
  ].join('\n')
  const st = parseStatus(text)
  assert.deepEqual(
    st.changed.map((c) => c.code),
    ['M', 'M', 'M', 'R', 'R', '??', 'U']
  )
  assert.equal(st.changed[3].file, 'src/new-name.js')
  assert.equal(st.changed[3].from, 'src/old-name.js')
})

test('tracker action=local honors the documented dir filter', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ph-tool-dir-'))
  try {
    makeRepo(root, 'one')
    makeRepo(root, 'two')
    clearScanCache()
    const ctx = { get: () => null }
    const config = { localRoots: [root] }
    const filtered = await runTracker({ action: 'local', dir: path.join(root, 'two') }, {}, { ctx, config })
    assert.match(filtered, /two/)
    assert.equal(filtered.includes('- one ·'), false)
    const none = await runTracker({ action: 'local', dir: path.join(root, 'nope') }, {}, { ctx, config })
    assert.match(none, /匹配 0 \/ 共 2/)
    assert.equal(none.includes('- one ·'), false)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    clearScanCache()
  }
})

test('tracker local/ticket actions do not resolve remote accounts up front (no gh CLI / creds dependency)', async () => {
  const root2 = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ph-tool-lazy-'))
  try {
    makeRepo(root2, 'lazy-one')
    clearScanCache()
    let accountLoads = 0
    const ctx = {
      get: () => null,
      __stateDir: (process.env.TRACKER_STATE_DIR ?? path.join(os.tmpdir(), 'dsh-tracker-lazy')) + '-tool-lazy'
    }
    fs.rmSync(ctx.__stateDir, { recursive: true, force: true })
    const deps = {
      ctx,
      config: { localRoots: [root2], ticketsEnabled: true },
      loadAccounts: async () => {
        accountLoads++
        throw new Error('account resolution must not run for local/ticket actions')
      }
    }
    const local = await runTracker({ action: 'local' }, {}, deps)
    assert.match(local, /lazy-one/)
    const tickets = await runTracker({ action: 'tickets' }, {}, deps)
    assert.match(tickets, /工单队列/)
    assert.equal(accountLoads, 0, 'neither local nor tickets may touch credentials/gh')
  } finally {
    fs.rmSync(root2, { recursive: true, force: true })
    clearScanCache()
  }
})
