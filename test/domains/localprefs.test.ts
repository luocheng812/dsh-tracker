/** Local repository preferences (#35): pin / group / ignore — pure helpers + stateDir store + route. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  defaultPref,
  normalizePrefs,
  prefFor,
  updatePref,
  validatePrefPatch,
  readLocalPrefs,
  writeLocalPrefs
} from '../../src/host/services/localprefs.ts'
import { clearScanCache } from '../../src/host/services/localgit.ts'
import { createRoutes } from '../../src/host/routes/index.ts'

test('normalizePrefs drops garbage and defaults missing entries', () => {
  const prefs = normalizePrefs({
    repos: { 'D:/a': { pinned: true, group: ' work ', ignored: false }, 'D:/b': null, 'D:/c': { pinned: 'yes' } }
  })
  assert.equal(prefs.repos['D:/a'].pinned, true)
  assert.equal(prefs.repos['D:/a'].group, 'work')
  assert.deepEqual(prefs.repos['D:/b'], undefined)
  assert.equal(prefs.repos['D:/c'].pinned, false)
  assert.deepEqual(prefFor(prefs, 'D:/missing'), { pinned: false, group: '', ignored: false })
  assert.deepEqual(defaultPref(), { pinned: false, group: '', ignored: false })
})

test('validatePrefPatch accepts only known fields with right types and rejects others', () => {
  assert.deepEqual(validatePrefPatch({ pinned: true }), { pinned: true })
  assert.deepEqual(validatePrefPatch({ group: '  work  ' }), { group: 'work' })
  assert.deepEqual(validatePrefPatch({ ignored: false }), { ignored: false })
  assert.throws(() => validatePrefPatch({ pinned: 'yes' }), /pinned must be a boolean/)
  assert.throws(() => validatePrefPatch({ group: 5 }), /group must be a string/)
  assert.throws(() => validatePrefPatch({ group: 'x'.repeat(41) }), /at most 40/)
  assert.throws(() => validatePrefPatch({ bogus: 1 }), /unknown preference field/)
})

test('updatePref merges a partial patch and drops entries that return to defaults', () => {
  let prefs: any = { repos: {} }
  prefs = updatePref(prefs, 'D:/a', { pinned: true })
  assert.deepEqual(prefs.repos['D:/a'], { pinned: true, group: '', ignored: false })
  prefs = updatePref(prefs, 'D:/a', { group: 'work' })
  assert.deepEqual(prefs.repos['D:/a'], { pinned: true, group: 'work', ignored: false })
  prefs = updatePref(prefs, 'D:/a', { pinned: false, group: '' })
  assert.equal(prefs.repos['D:/a'], undefined)
})

test('readLocalPrefs / writeLocalPrefs persist in stateDir atomically and default to empty', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-prefs-'))
  try {
    const ctx = { get: () => null, __stateDir: dir }
    assert.deepEqual((await readLocalPrefs(ctx, {})).repos, {})
    await writeLocalPrefs(ctx, {}, updatePref({ repos: {} }, 'D:/a', { pinned: true, group: 'g' }))
    assert.ok(fs.existsSync(path.join(dir, 'localPrefs.json')))
    assert.deepEqual((await readLocalPrefs(ctx, {})).repos['D:/a'], { pinned: true, group: 'g', ignored: false })
    fs.writeFileSync(path.join(dir, 'localPrefs.json'), '{broken json')
    assert.deepEqual((await readLocalPrefs(ctx, {})).repos, {})
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

function git(dir: string, args: string[]): string {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
}

function makeRepo(root: string, name: string): string {
  const dir = path.join(root, name)
  fs.mkdirSync(dir, { recursive: true })
  git(dir, ['init', '-q'])
  git(dir, ['config', 'user.email', 't@example.com'])
  git(dir, ['config', 'user.name', 'T'])
  fs.writeFileSync(path.join(dir, 'README.md'), '# x\n')
  git(dir, ['add', '.'])
  git(dir, ['commit', '-q', '-m', 'init'])
  return dir
}

test('GET/POST /local/prefs: local state only, rejects unknown dirs and invalid fields', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-prefs-routes-'))
  try {
    const dir = makeRepo(root, 'pref-repo')
    clearScanCache()
    const stateDir = path.join(root, 'state')
    const { routes } = createRoutes({
      ctx: { get: () => null },
      config: { localRoots: [root], stateDir },
      loadAccounts: async () => [],
      fetchImpl: async () => new Response('{}')
    })
    const route = routes.find((r) => r.path.endsWith('/local/prefs'))
    assert.ok(route)
    const empty = await (await route.fetch(new Request('http://x/api/dsh-tracker/local/prefs'))).json()
    assert.deepEqual(empty.value.repos, {})
    const res = await route.fetch(
      new Request('http://x/api/dsh-tracker/local/prefs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dir, pinned: true, group: 'work' })
      })
    )
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.deepEqual(body.value.pref, { pinned: true, group: 'work', ignored: false })
    assert.ok(fs.existsSync(path.join(stateDir, 'localPrefs.json')))
    const unknown = await route.fetch(
      new Request('http://x/api/dsh-tracker/local/prefs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dir: path.join(root, 'nope'), pinned: true })
      })
    )
    assert.equal(unknown.status, 404)
    const bad = await route.fetch(
      new Request('http://x/api/dsh-tracker/local/prefs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ dir, pinned: 'yes' })
      })
    )
    assert.equal(bad.status, 400)
    const missing = await route.fetch(
      new Request('http://x/api/dsh-tracker/local/prefs', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pinned: true })
      })
    )
    assert.equal(missing.status, 400)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    clearScanCache()
  }
})
