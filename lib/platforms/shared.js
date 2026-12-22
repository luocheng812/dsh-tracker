/** Small pure helpers shared by all platform adapters. */
import { PlatformError, redact } from './errors.js'

/** Join a base URL and path segments, encoding each segment. */
export function joinUrl(base, ...segments) {
  const root = String(base).replace(/\/+$/, '')
  return root + '/' + segments.map((s) => String(s).split('/').map(encodeURIComponent).join('/')).join('/')
}

/** Append query parameters, skipping null/undefined/empty values. */
export function withQuery(url, query = {}) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue
    params.set(key, String(value))
  }
  const text = params.toString()
  return text ? `${url}?${text}` : url
}

/** Normalize any platform timestamp to ISO-8601 UTC, or null. */
export function toIso(value) {
  if (value === undefined || value === null || value === '') return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString()
}

/** A user summary from a platform user object; empty login becomes null. */
export function userOf(raw) {
  if (!raw) return null
  const login = String(raw.login ?? raw.username ?? raw.name ?? '').trim()
  if (!login) return null
  return { login, ...(raw.name ? { name: String(raw.name) } : {}) }
}

/**
 * Wrap items with a page cursor. `total` is included only when the platform reported it.
 * `hasMore` lets a caller with a pre-filter raw page count override the items.length heuristic
 * (e.g. GitHub’s issues endpoint returns pull requests that get filtered out afterwards).
 */
export function pageOf(items, { page = 1, limit = 30, total = undefined, hasMore = undefined } = {}) {
  const hasTotal = Number.isFinite(total)
  const nextPage = hasTotal ? (page * limit < total ? page + 1 : null) : (hasMore ?? items.length >= limit) ? page + 1 : null
  return { items, page: { nextPage, total: hasTotal ? total : null } }
}

/** Names of a label list from strings or objects. */
export function labelsOf(raw) {
  if (!Array.isArray(raw)) return []
  return raw
    .map((label) =>
      typeof label === 'string'
        ? { name: label }
        : label && typeof label === 'object'
          ? { name: String(label.name ?? ''), ...(label.color ? { color: String(label.color) } : {}) }
          : null
    )
    .filter((label) => label && label.name)
}

/** First line of a platform error body, bounded and redacted. */
export function describeBody(body) {
  if (!body) return ''
  if (typeof body === 'object') {
    const message = body.message ?? body.error ?? body.error_description
    if (typeof message === 'string' && message.trim()) return redact(message.trim()).slice(0, 300)
    return ''
  }
  const text = String(body)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return redact(text).slice(0, 300)
}

/** A positive integer limit clamped to the platform maximum. */
export function clampLimit(limit, max = 100, fallback = 30) {
  const n = Number(limit)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.max(1, Math.min(max, Math.floor(n)))
}

/** Ensure an adapter method exists and is allowed; used by callers before writes. */
export function requireCapability(adapter, group, name) {
  if (!adapter || !adapter.capabilities?.[group]?.[name]) {
    throw new PlatformError('unsupported', `${adapter?.platform ?? 'platform'} does not support ${group}.${name}`, { platform: adapter?.platform })
  }
}
