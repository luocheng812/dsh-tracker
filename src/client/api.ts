/** Thin fetch wrapper for this package's owner-authenticated Host routes under /api/dsh-tracker. */
import { t } from './i18n.ts'

export interface ApiError extends Error {
  code?: string
}

export interface ApiOptions {
  method?: string
  body?: unknown
}

const API_BASE = 'api/dsh-tracker/'

export async function api<T = any>(path: string, options: ApiOptions = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(API_BASE + path, {
      method: options.method || 'GET',
      headers: Object.assign(
        { Accept: 'application/json' },
        options.body !== undefined ? { 'Content-Type': 'application/json' } : {}
      ) as Record<string, string>,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store'
    })
  } catch (err) {
    const nerr = new Error(t('network.error')) as ApiError
    nerr.code = 'network'
    throw nerr
  }
  let json: any = null
  try {
    json = await res.json()
  } catch (err) {}
  if (!res.ok || (json && json.ok === false)) {
    const info = json && json.error ? json.error : {}
    const err = new Error(info.message || 'HTTP ' + res.status) as ApiError
    err.code = info.code || 'unavailable'
    throw err
  }
  return (json ? json.value : null) as T
}

export type QueryValue = string | number | boolean | null | undefined

export function withParams(path: string, params: Record<string, QueryValue>): string {
  const q: string[] = []
  for (const name of Object.keys(params)) {
    const value = params[name]
    if (value !== undefined && value !== null && value !== '') {
      q.push(encodeURIComponent(name) + '=' + encodeURIComponent(String(value)))
    }
  }
  return q.length ? path + '?' + q.join('&') : path
}
