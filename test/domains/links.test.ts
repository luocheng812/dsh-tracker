/** Local ↔ remote branch links (#29): pure helpers and GET /local/links route. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildBranchLinks,
  closingIssueNumbers,
  issueNumbersFromBranch,
  linkCandidateIssueNumbers,
  linkPull,
  matchPulls
} from '../../src/host/domain/links.ts'
import { clearScanCache } from '../../src/host/services/localgit.ts'
import { createRoutes } from '../../src/host/routes/index.ts'

test('issueNumbersFromBranch extracts the issue number from typed branch names', () => {
  assert.deepEqual(issueNumbersFromBranch('feat/26-inbox'), [26])
  assert.deepEqual(issueNumbersFromBranch('fix/123'), [123])
  assert.deepEqual(issueNumbersFromBranch('docs/12-iteration-playbook'), [12])
  assert.deepEqual(issueNumbersFromBranch('main'), [])
  assert.deepEqual(issueNumbersFromBranch(''), [])
  assert.deepEqual(issueNumbersFromBranch('feature/no-number'), [])
})

test('closingIssueNumbers reads Closes / Fixes / Resolves refs, case-insensitively and without duplicates', () => {
  assert.deepEqual(closingIssueNumbers('Closes #26'), [26])
  assert.deepEqual(closingIssueNumbers('fixes #7.\nResolves: #9 and closes #7'), [7, 9])
  assert.deepEqual(closingIssueNumbers('no refs here #26'), [])
  assert.deepEqual(closingIssueNumbers(null), [])
})

test('matchPulls keeps only PRs on the branch, preferring open then newest', () => {
  const pulls = [
    { number: 1, state: 'closed', updatedAt: '2026-01-01T00:00:00Z', head: { ref: 'feat/1-x' }, body: '' },
    { number: 2, state: 'open', updatedAt: '2026-01-02T00:00:00Z', head: { ref: 'feat/1-x' }, body: '' },
    { number: 3, state: 'open', updatedAt: '2026-01-03T00:00:00Z', head: { ref: 'feat/1-x' }, body: '' },
    { number: 4, state: 'open', updatedAt: '2026-01-04T00:00:00Z', head: { ref: 'other' }, body: '' }
  ]
  const matched = matchPulls(pulls, 'feat/1-x')
  assert.deepEqual(
    matched.map((p: any) => p.number),
    [3, 2, 1]
  )
})

test('linkCandidateIssueNumbers combines branch numbers with closing refs from matched PRs', () => {
  assert.deepEqual(linkCandidateIssueNumbers('feat/26-inbox', [{ body: 'Closes #26' }, { body: 'Fixes #30' }]), [26, 30])
  assert.deepEqual(linkCandidateIssueNumbers('main', []), [])
})

test('linkPull trims a PR to the link fields; buildBranchLinks assembles the value', () => {
  assert.deepEqual(
    linkPull({
      number: 7,
      title: 'T',
      state: 'open',
      isDraft: true,
      webUrl: 'https://x/7',
      head: { ref: 'h' },
      base: { ref: 'b' },
      updatedAt: 'u',
      body: 'big'
    }),
    {
      number: 7,
      title: 'T',
      state: 'open',
      isDraft: true,
      url: 'https://x/7',
      head: 'h',
      base: 'b',
      updatedAt: 'u'
    }
  )
  const value = buildBranchLinks({ dir: 'D:/r', name: 'r', platform: 'github', slug: 'o/r', branch: 'feat/1', supported: true })
  assert.equal(value.pulls.length, 0)
  assert.equal(value.supported, true)
  assert.deepEqual(value.errors, [])
})

function git(dir: string, args: string[]): string {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
}

function makeBranchRepo(root: string, branch: string): string {
  const dir = path.join(root, 'links-repo')
  fs.mkdirSync(dir, { recursive: true })
  git(dir, ['init', '-q'])
  git(dir, ['config', 'user.email', 'test@example.com'])
  git(dir, ['config', 'user.name', 'Tester'])
  fs.writeFileSync(path.join(dir, 'README.md'), '# x\n')
  git(dir, ['add', '.'])
  git(dir, ['commit', '-q', '-m', 'init'])
  git(dir, ['remote', 'add', 'origin', 'https://github.com/alice/demo.git'])
  git(dir, ['switch', '-c', branch, '-q'])
  return dir
}

test('GET /local/links maps the current branch to PRs and closing issues (read-only)', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-links-'))
  try {
    const dir = makeBranchRepo(root, 'feat/26-inbox')
    clearScanCache()
    const calls: string[] = []
    const fetchImpl = async (url: any, _init: any = {}) => {
      calls.push(String(url))
      if (String(url).includes('/pulls?')) {
        return new Response(
          JSON.stringify([
            {
              number: 28,
              title: 'inbox',
              state: 'closed',
              merged_at: '2026-12-24T02:08:45Z',
              draft: false,
              head: { ref: 'feat/26-inbox', sha: 'a' },
              base: { ref: 'main', sha: 'b' },
              html_url: 'https://github.com/alice/demo/pull/28',
              updated_at: '2026-12-24T02:08:45Z',
              body: 'Closes #26'
            },
            {
              number: 99,
              title: 'other',
              state: 'open',
              head: { ref: 'other', sha: 'c' },
              base: { ref: 'main', sha: 'b' },
              html_url: 'https://github.com/alice/demo/pull/99',
              body: ''
            }
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }
      if (String(url).includes('/issues/26')) {
        return new Response(
          JSON.stringify({
            number: 26,
            title: 'inbox issue',
            state: 'closed',
            html_url: 'https://github.com/alice/demo/issues/26',
            updated_at: '2026-12-24T00:00:00Z',
            labels: [],
            user: { login: 'alice' }
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
      }
      return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } })
    }
    const { routes } = createRoutes({
      ctx: { get: () => null },
      config: { localRoots: [root], stateDir: path.join(root, 'state') },
      loadAccounts: async () => [{ platform: 'github', token: 't' }],
      fetchImpl: fetchImpl as any
    })
    const route = routes.find((r) => r.path.endsWith('/local/links'))
    assert.ok(route)
    const res = await route.fetch(new Request('http://x/api/dsh-tracker/local/links?dir=' + encodeURIComponent(dir)))
    const body = await res.json()
    assert.equal(res.status, 200)
    assert.equal(body.value.branch, 'feat/26-inbox')
    assert.equal(body.value.supported, true)
    assert.equal(body.value.pulls.length, 1)
    assert.equal(body.value.pulls[0].number, 28)
    assert.equal(body.value.pulls[0].state, 'merged')
    assert.equal(body.value.pulls[0].url, 'https://github.com/alice/demo/pull/28')
    assert.deepEqual(body.value.candidateIssueNumbers, [26])
    assert.equal(body.value.issues.length, 1)
    assert.equal(body.value.issues[0].number, 26)
    assert.match(calls.find((c) => c.includes('/pulls?')) as string, /head=alice%3Afeat%2F26-inbox/)
    assert.ok(calls.every((c) => !c.includes('/pulls/28')))
    const missing = await route.fetch(
      new Request('http://x/api/dsh-tracker/local/links?dir=' + encodeURIComponent(path.join(root, 'nope')))
    )
    assert.equal(missing.status, 404)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    clearScanCache()
  }
})

test('GET /local/links reports a missing remote or account without inventing matches', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-links-'))
  try {
    const dir = path.join(root, 'no-remote')
    fs.mkdirSync(dir)
    git(dir, ['init', '-q'])
    git(dir, ['config', 'user.email', 't@example.com'])
    git(dir, ['config', 'user.name', 'T'])
    fs.writeFileSync(path.join(dir, 'a.txt'), 'x\n')
    git(dir, ['add', '.'])
    git(dir, ['commit', '-q', '-m', 'init'])
    clearScanCache()
    const { routes } = createRoutes({
      ctx: { get: () => null },
      config: { localRoots: [root], stateDir: path.join(root, 'state') },
      loadAccounts: async () => [],
      fetchImpl: async () => new Response('{}')
    })
    const route = routes.find((r) => r.path.endsWith('/local/links'))
    assert.ok(route)
    const res = await route.fetch(new Request('http://x/api/dsh-tracker/local/links?dir=' + encodeURIComponent(dir)))
    const body = await res.json()
    assert.equal(res.status, 200)
    assert.equal(body.value.supported, false)
    assert.equal(body.value.pulls.length, 0)
    assert.ok(body.value.errors.some((e: any) => e.code === 'no-remote'))
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    clearScanCache()
  }
})
