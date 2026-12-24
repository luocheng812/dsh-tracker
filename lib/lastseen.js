/** "What changed since I last looked" (#31): pure cursor/digest helpers + a tiny stateDir cursor store. */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { stateDir } from './governance.js'

export const LAST_SEEN_FILE = 'lastSeen.json'

function toIsoOrNull(value) {
  if (value === undefined || value === null || value === '') return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

/** Normalize whatever is on disk into { v: 1, platforms: { github: '<iso>' } }. */
export function normalizeLastSeen(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const platforms = src.platforms && typeof src.platforms === 'object' ? src.platforms : {}
  const out = {}
  for (const [key, value] of Object.entries(platforms)) {
    const iso = toIsoOrNull(value)
    if (iso) out[key] = iso
  }
  return { v: 1, platforms: out }
}

/** Advance a cursor to the maximum of its current value and the new time (never moves backwards). */
export function advanceCursor(cursors, platform, atIso) {
  const next = { ...normalizeLastSeen(cursors).platforms }
  const at = toIsoOrNull(atIso)
  if (!at) return next
  const prev = next[platform]
  if (!prev || new Date(at).getTime() > new Date(prev).getTime()) next[platform] = at
  return next
}

/** Items strictly newer than the cursor, newest first. */
export function changedSince(items, since) {
  const sinceMs = since ? new Date(since).getTime() : NaN
  const list = Array.isArray(items) ? items : []
  return list
    .filter((item) => {
      const ms = item && item.updatedAt ? new Date(item.updatedAt).getTime() : NaN
      if (!Number.isFinite(ms)) return false
      return Number.isFinite(sinceMs) ? ms > sinceMs : true
    })
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
}

/** Counts by item kind for a digest. */
export function digestCounts(items) {
  const counts = { issue: 0, pr: 0, total: 0 }
  for (const item of Array.isArray(items) ? items : []) {
    if (item && item.kind === 'pr') counts.pr++
    else counts.issue++
    counts.total++
  }
  return counts
}

/** Assemble the GET /changes value from raw adapter items. */
export function buildChangesDigest({ platform = '', since = null, firstRun = true, items = [], errors = [], limit = 20, generatedAt = new Date().toISOString() } = {}) {
  if (firstRun || !since) {
    return {
      platform,
      supported: true,
      firstRun: true,
      since: null,
      baselineAt: generatedAt,
      generatedAt,
      items: [],
      counts: { issue: 0, pr: 0, total: 0 },
      errors: Array.isArray(errors) ? errors : []
    }
  }
  const changed = changedSince(items, since).slice(0, Math.max(1, Math.min(100, Number(limit) || 20)))
  return {
    platform,
    supported: true,
    firstRun: false,
    since,
    baselineAt: null,
    generatedAt,
    items: changed,
    counts: digestCounts(changed),
    errors: Array.isArray(errors) ? errors : []
  }
}

/**
 * Collect the "what changed" digest from the connected adapters. Only GitHub currently
 * exposes the cross-repo inbox feed; other platforms report `unsupported` rather than
 * fabricating items. Shared by the HTTP route and the tracker tool.
 */
export async function collectChanges({ adapters = [], problems = [], store = { platforms: {} }, limit = 20, wanted = '' } = {}) {
  const items = []
  const errors = [...problems]
  const platforms = []
  let firstRun = false
  for (const adapter of adapters) {
    if (wanted && adapter.platform !== wanted) continue
    if (adapter.platform !== 'github' || typeof adapter.listInbox !== 'function') {
      errors.push({ platform: adapter.platform, code: 'unsupported', message: adapter.platform + ' does not provide a cross-repo change feed' })
      continue
    }
    const since = store.platforms?.[adapter.platform] || null
    platforms.push({ platform: adapter.platform, since })
    if (!since) {
      firstRun = true
      continue
    }
    try {
      const result = await adapter.listInbox()
      for (const bucket of Object.keys(result.pages ?? {})) {
        for (const item of result.pages[bucket] ?? []) {
          if (!item.updatedAt) continue
          if (new Date(item.updatedAt).getTime() <= new Date(since).getTime()) continue
          items.push(item)
        }
      }
      for (const error of result.errors ?? []) errors.push({ platform: adapter.platform, ...error })
    } catch (error) {
      errors.push({ platform: adapter.platform, bucket: 'all', code: String(error?.code ?? 'unavailable'), message: String(error?.message ?? error).slice(0, 300) })
    }
  }
  const value = buildChangesDigest({ since: platforms[0]?.since ?? null, firstRun, items, errors, limit })
  value.platforms = platforms
  return value
}

/** Render the digest as compact Markdown for the tracker tool. */
export function renderChanges(value) {
  const lines = ['# 上次查看以来的变化']
  if (!value || value.supported === false || value.firstRun) {
    lines.push('')
    lines.push(value && value.firstRun ? '还没有基线：先用 changes_mark（或 UI 的「标记已查看」）记录当前时间，之后再看增量。' : '当前没有可用的平台支持跨仓库增量摘要。')
    if (value && value.errors && value.errors.length) lines.push(...value.errors.map((e) => '- ' + e.code + ': ' + e.message))
    return lines.join('\n')
  }
  lines.push('')
  if (value.errors && value.errors.length) lines.push('部分平台不可用: ' + value.errors.map((e) => (e.platform || '?') + ' ' + (e.code || 'error')).join(', '))
  lines.push('自 ' + String(value.since).replace('T', ' ').slice(0, 16) + ' 以来：' + value.counts.total + ' 条（issue ' + value.counts.issue + ' · PR ' + value.counts.pr + '）')
  if (!value.items.length) lines.push('(无变化)')
  for (const item of value.items) {
    const label = item.kind === 'pr' ? '!' + item.number : '#' + item.number
    lines.push(
      '- ' +
        (item.platform ? item.platform + ':' : '') +
        (item.project || '?') +
        ' ' +
        label +
        ' [' +
        item.state +
        '] ' +
        item.title +
        ' · ' +
        String(item.updatedAt || '')
          .replace('T', ' ')
          .slice(0, 16) +
        (item.url ? ' · ' + item.url : '')
    )
  }
  if (value.errors && value.errors.length) lines.push('', '## 部分失败', ...value.errors.map((e) => '- ' + (e.platform || '') + ' ' + e.bucket + ': ' + e.code + ' — ' + e.message))
  return lines.join('\n')
}

export function lastSeenPath(ctx, config = {}) {
  return path.join(stateDir(ctx, config), LAST_SEEN_FILE)
}

/** Read the cursor store; a missing file is an empty store, a corrupt one is ignored (not overwritten). */
export async function readLastSeen(ctx, config = {}) {
  try {
    const text = await fs.readFile(lastSeenPath(ctx, config), 'utf8')
    return normalizeLastSeen(JSON.parse(text))
  } catch {
    return { v: 1, platforms: {} }
  }
}

/** Persist the cursor store atomically (temp file + rename in the same stateDir). */
export async function writeLastSeen(ctx, config, cursors) {
  const file = lastSeenPath(ctx, config)
  await fs.mkdir(path.dirname(file), { recursive: true })
  const value = { v: 1, updatedAt: new Date().toISOString(), platforms: normalizeLastSeen(cursors).platforms }
  const tmp = file + '.tmp-' + process.pid + '-' + Math.random().toString(16).slice(2)
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8')
  await fs.rename(tmp, file)
  return value
}

/** Advance the cursor(s) and persist; never moves a cursor backwards. */
export async function markLastSeen(ctx, config, { at = new Date().toISOString(), platforms = ['github'] } = {}) {
  const store = await readLastSeen(ctx, config)
  const next = { ...store.platforms }
  for (const platform of platforms) {
    const merged = advanceCursor({ platforms: next }, platform, at)
    if (merged[platform]) next[platform] = merged[platform]
  }
  const saved = await writeLastSeen(ctx, config, { platforms: next })
  return saved
}
