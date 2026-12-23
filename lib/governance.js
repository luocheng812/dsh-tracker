/**
 * Local governance helpers: append-only audit log and an idempotency cache for writes.
 * State lives outside the repo and profile, under the plugin's own app-data directory
 * (override with PROJECT_HUB_STATE_DIR or ctx.__stateDir in tests).
 */
import { promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const APP_DIR = 'dsh-project-hub'

export function stateDir(ctx, config = {}) {
  if (ctx && ctx.__stateDir) return ctx.__stateDir
  if (typeof config.stateDir === 'string' && config.stateDir) return config.stateDir
  if (process.env.PROJECT_HUB_STATE_DIR) return process.env.PROJECT_HUB_STATE_DIR
  const local = process.env.LOCALAPPDATA
  if (local) return join(local, APP_DIR)
  return join(homedir(), '.' + APP_DIR)
}

function auditPath(ctx, config) {
  return join(stateDir(ctx, config), 'audit.jsonl')
}

function idempotencyPath(ctx, config) {
  return join(stateDir(ctx, config), 'idempotency.json')
}

/**
 * Append one JSON line to the audit log.
 * @param {any} ctx
 * @param {object} config
 * @param {{action:string, platform:string, project:string, number?:string|number|null, outcome:'intent'|'ok'|'error'|'dry_run', code?:string|null, summary?:string|null, ms?:number, idempotencyKey?:string|null}} event
 */
export async function appendAudit(ctx, config, event) {
  const dir = stateDir(ctx, config)
  await fs.mkdir(dir, { recursive: true })
  const record = {
    v: 1,
    at: new Date().toISOString(),
    action: String(event.action ?? ''),
    platform: String(event.platform ?? ''),
    project: String(event.project ?? ''),
    number: event.number ?? null,
    outcome: String(event.outcome ?? 'ok'),
    ...(event.code ? { code: String(event.code) } : {}),
    ...(event.summary ? { summary: String(event.summary).slice(0, 300) } : {}),
    ...(Number.isFinite(event.ms) ? { ms: Math.round(event.ms) } : {}),
    ...(event.idempotencyKey ? { idempotencyKey: String(event.idempotencyKey).slice(0, 200) } : {}),
    ...(event.via ? { via: String(event.via).slice(0, 20) } : {}),
    ...(event.agent ? { agent: String(event.agent).slice(0, 80) } : {}),
    ...(event.callId ? { callId: String(event.callId).slice(0, 80) } : {})
  }
  await fs.appendFile(auditPath(ctx, config), JSON.stringify(record) + '\n', 'utf8')
  return record
}

/** Read the audit log (oldest first); malformed lines are skipped and counted. */
export async function readAudit(ctx = null, config = {}, { limit = 200 } = {}) {
  try {
    const text = await fs.readFile(auditPath(ctx, config), 'utf8')
    const out = []
    let bad = 0
    for (const line of text.split('\n')) {
      if (!line.trim()) continue
      try {
        out.push(JSON.parse(line))
      } catch {
        bad += 1
      }
    }
    return { entries: out.slice(-Math.max(1, Math.min(1000, Number(limit) || 200))), total: out.length, bad }
  } catch (error) {
    if (error && error.code === 'ENOENT') return { entries: [], total: 0, bad: 0 }
    throw error
  }
}

/** Default idempotency TTL: 24 hours. */
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000

/**
 * Tiny persistent idempotency cache keyed by a caller-supplied key.
 * run(key, fn) returns the cached value when the same key was completed before,
 * or runs fn once and stores its result. Concurrent calls with the same key share
 * the in-flight promise.
 */
export function createIdempotency(ctx, config, { ttlMs = IDEMPOTENCY_TTL_MS, now = Date.now } = {}) {
  let cache = null
  let loading = null
  const inflight = new Map()

  async function load() {
    if (cache) return cache
    if (!loading) {
      loading = (async () => {
        try {
          const parsed = JSON.parse(await fs.readFile(idempotencyPath(ctx, config), 'utf8'))
          cache = parsed && typeof parsed === 'object' ? parsed : {}
        } catch {
          cache = {}
        }
        return cache
      })()
    }
    return loading
  }

  async function persist() {
    const dir = stateDir(ctx, config)
    await fs.mkdir(dir, { recursive: true })
    const file = idempotencyPath(ctx, config)
    const tmp = file + '.tmp-' + process.pid + '-' + Math.random().toString(16).slice(2)
    await fs.writeFile(tmp, JSON.stringify(cache), 'utf8')
    await fs.rename(tmp, file)
  }

  function prune() {
    const cutoff = now() - ttlMs
    for (const [key, entry] of Object.entries(cache)) {
      if (!entry || !Number.isFinite(entry.at) || entry.at < cutoff) delete cache[key]
    }
  }

  return {
    async run(key, fn) {
      const scope = String(key ?? '').trim()
      if (!scope) return { value: await fn(), replayed: false }
      await load()
      prune()
      if (cache[scope]) return { value: cache[scope].value, replayed: true }
      if (inflight.has(scope)) {
        const value = await inflight.get(scope)
        return { value, replayed: true }
      }
      const promise = (async () => {
        const value = await fn()
        cache[scope] = { at: now(), value }
        await persist()
        return value
      })()
      inflight.set(scope, promise)
      try {
        return { value: await promise, replayed: false }
      } finally {
        inflight.delete(scope)
      }
    }
  }
}
