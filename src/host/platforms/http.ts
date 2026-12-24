/** One fetch wrapper: timeouts, error classification, no token in URLs shown to users, retry for GET only. */
import { PlatformError, codeFromStatus, redact } from './errors.ts'
import { describeBody, withQuery } from './shared.ts'

const TIMEOUT_MS = 20000

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

interface RequestOptions {
  method?: string
  headers?: Record<string, string>
  body?: unknown
  query?: Record<string, unknown>
  rawText?: boolean
  retries?: number
}

/** Create a fetch wrapper bound to one platform. */
export function createHttp({
  platform,
  fetchImpl = globalThis.fetch,
  redactUrl = (u: string) => u,
  timeoutMs = TIMEOUT_MS
}: {
  platform: string
  fetchImpl?: typeof fetch
  redactUrl?: (url: string) => string
  timeoutMs?: number
}) {
  async function once(url: string, { method = 'GET', headers = {}, body, query, rawText = false }: RequestOptions = {}) {
    const fullUrl = withQuery(url, query)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetchImpl(fullUrl, {
        method,
        headers: { Accept: 'application/json', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal
      })
      const text = await response.text()
      if (!response.ok) {
        let detail = ''
        if (text) {
          try {
            detail = describeBody(JSON.parse(text))
          } catch {
            detail = describeBody(text)
          }
        }
        const safeUrl = redact(redactUrl(fullUrl))
        // GitHub signals primary/secondary rate limits with HTTP 403, not 429.
        const isRateLimited =
          response.status === 429 ||
          (response.status === 403 &&
            (response.headers.get('x-ratelimit-remaining') === '0' ||
              response.headers.get('retry-after') !== null ||
              /rate limit/i.test(text)))
        const code = isRateLimited ? 'rate_limited' : codeFromStatus(response.status)
        throw new PlatformError(code, detail || `${platform} returned HTTP ${response.status} for ${safeUrl}`, {
          httpStatus: response.status,
          platform,
          retryable: code === 'rate_limited' || response.status >= 500
        })
      }
      if (rawText) return { status: response.status, body: text, headers: response.headers }
      let parsed: unknown = null
      if (text) {
        try {
          parsed = JSON.parse(text)
        } catch {
          parsed = text
        }
      }
      return { status: response.status, body: parsed, headers: response.headers }
    } catch (error: any) {
      if (error instanceof PlatformError) throw error
      const aborted = error?.name === 'AbortError'
      throw new PlatformError(
        'unavailable',
        aborted ? `${platform} request timed out` : `${platform} request failed: ${redact(error?.message ?? error)}`,
        { platform }
      )
    } finally {
      clearTimeout(timer)
    }
  }

  async function request(url: string, options: RequestOptions = {}) {
    const method = (options.method ?? 'GET').toUpperCase()
    // Writes are never retried: a duplicate comment or issue is worse than a reported failure.
    const retries = method === 'GET' ? (options.retries ?? 2) : 0
    let lastError: any
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await once(url, { ...options, method })
      } catch (error) {
        lastError = error
        const retryable = error instanceof PlatformError && error.retryable && attempt < retries
        if (!retryable) throw error
        await sleep(250 * 2 ** attempt)
      }
    }
    throw lastError
  }

  return { request }
}
