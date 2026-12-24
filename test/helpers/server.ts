/** Shared test helpers for the server-side suites (mocked fetch, route lookup, temp state dirs). */
import os from 'node:os'
import path from 'node:path'

export interface RecordedCall {
  url: string
  method: string
  headers: Record<string, any>
  body: any
}

export interface MockFetchResult {
  status?: number
  body?: unknown
  text?: string
}

/** Build a fetch implementation backed by a handler that records every call. */
export function mockFetch(handler: (rec: RecordedCall, n: number) => MockFetchResult | Promise<MockFetchResult>) {
  const calls: RecordedCall[] = []
  const fetchImpl = (async (url: any, init: any = {}) => {
    const rec: RecordedCall = {
      url: String(url),
      method: init.method ?? 'GET',
      headers: init.headers ?? {},
      body: init.body && typeof init.body === 'string' ? JSON.parse(init.body) : init.body
    }
    calls.push(rec)
    const result = await handler(rec, calls.length)
    const isText = result.text !== undefined
    return new Response(isText ? result.text : JSON.stringify(result.body ?? {}), {
      status: result.status ?? 200,
      headers: { 'content-type': isText ? 'text/plain' : 'application/json' }
    })
  }) as unknown as typeof fetch
  return { fetchImpl, calls }
}

/** JSON Response helper for ad-hoc fetch implementations. */
export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

/** Unique temp directory for a test run; caller cleans it up. */
export function tempState(prefix: string): string {
  return path.join(os.tmpdir(), `${prefix}-${process.pid}-${Math.random().toString(36).slice(2, 8)}`)
}

export default { mockFetch, jsonResponse, tempState }
