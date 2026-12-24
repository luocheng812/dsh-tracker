/** #3 local attention rules: pure policy, host snapshot, tool output, settings persistence. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  attentionPolicy,
  attentionReasons,
  daysSinceCommit,
  withAttention,
  applyAttention,
  ATTENTION_DEFAULTS
} from '../../src/host/domain/attention.ts'
import { clearScanCache } from '../../src/host/services/localgit.ts'
import { createRoutes } from '../../src/host/routes/index.ts'
import { parseSettingsUpdate } from '../../src/host/services/settings.ts'

function git(dir: string, args: string[]): string {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
}

function makeRepo(root: string, name: string, { date = '2026-01-01', dirty = false }: { date?: string; dirty?: boolean } = {}): string {
  const dir = path.join(root, name)
  fs.mkdirSync(dir, { recursive: true })
  git(dir, ['init', '-q'])
  git(dir, ['config', 'user.email', 't@example.com'])
  git(dir, ['config', 'user.name', 'T'])
  fs.writeFileSync(path.join(dir, 'README.md'), '# ' + name + '\n')
  git(dir, ['add', '.'])
  git(dir, ['commit', '-q', '-m', 'init ' + name])
  if (date) {
    execFileSync('git', ['-C', dir, 'commit', '-q', '--allow-empty', '--date=' + date + 'T12:00:00Z', '-m', 'dated ' + name], {
      encoding: 'utf8',
      env: { ...process.env, GIT_COMMITTER_DATE: date + 'T12:00:00Z' }
    })
  }
  if (dirty) fs.writeFileSync(path.join(dir, 'README.md'), '# changed\n')
  return dir
}

test('attention defaults: only dirty + ahead, so the default stays quiet', () => {
  assert.deepEqual(ATTENTION_DEFAULTS, { behind: false, noUpstream: false, staleDays: 0 })
  assert.deepEqual(attentionPolicy({}), { behind: false, noUpstream: false, staleDays: 0 })
  const quiet = { changed: [], ahead: 0, behind: 5, upstream: '', lastCommit: { date: '2020-01-01' } }
  assert.deepEqual(attentionReasons(quiet, ATTENTION_DEFAULTS, Date.UTC(2026, 0, 1)), [])
  assert.equal(withAttention(quiet, ATTENTION_DEFAULTS, Date.UTC(2026, 0, 1)).attention.needs, false)
})

test('each rule is opt-in and reported independently', () => {
  const now = Date.UTC(2026, 0, 31)
  const behind = { changed: [], ahead: 0, behind: 3, upstream: 'origin/main', lastCommit: { date: '2026-01-20' } }
  assert.deepEqual(attentionReasons(behind, { behind: true, noUpstream: false, staleDays: 0 }, now), ['behind'])
  const noUp = { ...behind, behind: 0, upstream: '' }
  assert.deepEqual(attentionReasons(noUp, { behind: true, noUpstream: true, staleDays: 0 }, now), ['no-upstream'])
  const stale = { changed: [], ahead: 0, behind: 0, upstream: 'origin/main', lastCommit: { date: '2025-12-20' } }
  assert.equal(daysSinceCommit('2025-12-20', now), 42)
  assert.deepEqual(attentionReasons(stale, { behind: false, noUpstream: false, staleDays: 30 }, now), ['stale'])
  assert.deepEqual(attentionReasons(stale, { behind: false, noUpstream: false, staleDays: 60 }, now), [])
  // dirty/ahead always on, combined with the opt-in reasons
  const dirty = { changed: [{ code: 'M', file: 'a' }], ahead: 1, behind: 1, upstream: 'origin/main', lastCommit: { date: '2025-12-20' } }
  assert.deepEqual(attentionReasons(dirty, { behind: true, noUpstream: false, staleDays: 30 }, now), ['dirty', 'ahead', 'behind', 'stale'])
  // unknown/garbled dates never count as stale
  assert.equal(
    attentionReasons(
      { changed: [], ahead: 0, behind: 0, upstream: 'u', lastCommit: {} },
      { behind: false, noUpstream: false, staleDays: 30 },
      now
    ).includes('stale'),
    false
  )
  assert.equal(daysSinceCommit('not-a-date', now), null)
})

test('applyAttention adds per-repo attention, counts.attention and the effective policy', () => {
  const snapshot = {
    counts: { total: 3, dirty: 0, ahead: 0, noUpstream: 0, noCommits: 0 },
    repos: [
      { name: 'clean', changed: [], ahead: 0, behind: 0, upstream: 'origin/main', lastCommit: { date: '2026-01-30' } },
      { name: 'behind', changed: [], ahead: 0, behind: 2, upstream: 'origin/main', lastCommit: { date: '2026-01-30' } },
      { name: 'old', changed: [], ahead: 0, behind: 0, upstream: 'origin/main', lastCommit: { date: '2025-01-01' } }
    ]
  }
  const now = Date.UTC(2026, 0, 31)
  const off = applyAttention(snapshot, {}, now)
  assert.equal(off.counts.attention, 0)
  const on = applyAttention(snapshot, { localAttentionBehind: true, localAttentionStaleDays: 30 }, now)
  assert.equal(on.counts.attention, 2)
  assert.deepEqual(
    on.repos.map((r: any) => r.attention.reasons),
    [[], ['behind'], ['stale']]
  )
  assert.deepEqual(on.attentionPolicy, { behind: true, noUpstream: false, staleDays: 30 })
  assert.equal(on.repos[1].attention.staleDays, 1)
})

test('GET /local serves attention fields; settings round-trip the three rules', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-attention-route-'))
  const state = root + '-state'
  try {
    makeRepo(root, 'old-repo', { date: '2020-01-01' })
    clearScanCache()
    const config = { localRoots: [root], localAttentionStaleDays: 30, localAttentionNoUpstream: true, stateDir: state }
    const routes = createRoutes({ ctx: { get: () => null }, config, loadAccounts: async () => [] }).routes
    const local = routes.find((r) => r.path === '/api/dsh-tracker/local')
    assert.ok(local)
    const res = await local.fetch(new Request('http://x/api/dsh-tracker/local?refresh=1'))
    const value = (await res.json()).value
    assert.equal(value.counts.attention, 1)
    assert.deepEqual(value.attentionPolicy, { behind: false, noUpstream: true, staleDays: 30 })
    assert.deepEqual(value.repos[0].attention.reasons, ['no-upstream', 'stale'])
    // default config (no rules) -> the same repo is not attention
    clearScanCache()
    const plain = createRoutes({
      ctx: { get: () => null },
      config: { localRoots: [root], stateDir: state },
      loadAccounts: async () => []
    }).routes.find((r) => r.path === '/api/dsh-tracker/local')
    assert.ok(plain)
    const plainValue = (await (await plain.fetch(new Request('http://x/api/dsh-tracker/local?refresh=1'))).json()).value
    assert.equal(plainValue.counts.attention, 0)
    assert.deepEqual(plainValue.attentionPolicy, { behind: false, noUpstream: false, staleDays: 0 })
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    fs.rmSync(state, { recursive: true, force: true })
  }
})

test('POST /settings validates and persists attention rules', async () => {
  const seen: any[] = []
  const editor = {
    async edit(_entry: any, change: any) {
      seen.push(change({ writeEnabled: true }, {}))
    }
  }
  const patch = parseSettingsUpdate({ localAttentionBehind: true, localAttentionNoUpstream: true, localAttentionStaleDays: 45 })
  assert.deepEqual(patch.patch, { localAttentionBehind: true, localAttentionNoUpstream: true, localAttentionStaleDays: 45 })
  assert.throws(() => parseSettingsUpdate({ localAttentionStaleDays: -1 }), /localAttentionStaleDays/)
  assert.throws(() => parseSettingsUpdate({ localAttentionStaleDays: 4000 }), /localAttentionStaleDays/)
  assert.throws(() => parseSettingsUpdate({ localAttentionBehind: 'yes' }), /localAttentionBehind/)
  const route = createRoutes({
    ctx: { get: (n: string) => (n === 'configEditor' ? editor : null), fiber: { entry: {} } },
    config: { writeEnabled: true },
    loadAccounts: async () => []
  }).routes.find((r) => r.path === '/api/dsh-tracker/settings')
  assert.ok(route)
  const res = await route.fetch(
    new Request('http://x/api/dsh-tracker/settings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ localAttentionBehind: true, localAttentionStaleDays: 14 })
    })
  )
  assert.equal(res.status, 200)
  assert.equal(seen[0].localAttentionBehind, true)
  assert.equal(seen[0].localAttentionStaleDays, 14)
})
