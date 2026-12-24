/** Small pure helpers shared by all platform adapters. */
import { PlatformError, redact } from './errors.ts'
import type { Label, Page, PlatformAdapter, PlatformUser } from '../../shared/contracts.ts'

/** Join a base URL and path segments, encoding each segment. */
export function joinUrl(base: string, ...segments: string[]): string {
  const root = String(base).replace(/\/+$/, '')
  return root + '/' + segments.map((s) => String(s).split('/').map(encodeURIComponent).join('/')).join('/')
}

/** Append query parameters, skipping null/undefined/empty values. */
export function withQuery(url: string, query: Record<string, unknown> = {}): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue
    params.set(key, String(value))
  }
  const text = params.toString()
  return text ? url + '?' + text : url
}

/** Normalize any platform timestamp to ISO-8601 UTC, or null. */
export function toIso(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null
  const date = new Date(String(value))
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString()
}

/** A user summary from a platform user object; empty login becomes null. */
export function userOf(raw: any): PlatformUser | null {
  if (!raw) return null
  const login = String(raw.login ?? raw.username ?? raw.name ?? '').trim()
  if (!login) return null
  return { login, ...(raw.name ? { name: String(raw.name) } : {}) }
}

/** Wrap items with a page cursor. `total` is included only when the platform reported it. */
export function pageOf<T>(
  items: T[],
  {
    page = 1,
    limit = 30,
    total = undefined,
    hasMore = undefined
  }: { page?: number; limit?: number; total?: number; hasMore?: boolean } = {}
): Page<T> {
  const hasTotal = Number.isFinite(total)
  const nextPage = hasTotal
    ? (page as number) * limit < (total as number)
      ? page + 1
      : null
    : (hasMore ?? items.length >= limit)
      ? page + 1
      : null
  return { items, page: { nextPage, total: hasTotal ? (total as number) : null } }
}

/** Names of a label list from strings or objects. */
export function labelsOf(raw: unknown): Label[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((label) =>
      typeof label === 'string'
        ? { name: label }
        : label && typeof label === 'object'
          ? { name: String((label as any).name ?? ''), ...((label as any).color ? { color: String((label as any).color) } : {}) }
          : null
    )
    .filter((label): label is Label => Boolean(label && label.name))
}

/** First line of a platform error body, bounded and redacted. */
export function describeBody(body: unknown): string {
  if (!body) return ''
  if (typeof body === 'object') {
    const b = body as any
    const message = b.message ?? b.error ?? b.error_description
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
export function clampLimit(limit: unknown, max = 100, fallback = 30): number {
  const n = Number(limit)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.max(1, Math.min(max, Math.floor(n)))
}

/** Ensure an adapter method exists and is allowed; used by callers before writes. */
export function requireCapability(adapter: PlatformAdapter | null | undefined, group: string, name: string): void {
  if (!adapter || !(adapter.capabilities as any)?.[group]?.[name]) {
    throw new PlatformError('unsupported', `${adapter?.platform ?? 'platform'} does not support ${group}.${name}`, {
      platform: adapter?.platform
    })
  }
}
