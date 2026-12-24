/** Shared route-building context: responses, error mapping, parameter validation. Project refs live in services/project. */
import { PlatformError } from '../platforms/errors.ts'
import type { Policy } from '../../shared/contracts.ts'
import type { createWriteGateway } from '../services/writegateway.ts'
export { pathId, splitProject } from '../services/project.ts'

export const PREFIX = '/api/dsh-tracker'

export interface RouteDef {
  path: string
  methods: string[]
  requestBody: string
  fetch: (request: Request) => Promise<Response>
}

export type WriteGateway = ReturnType<typeof createWriteGateway>

export interface RouteContext {
  ctx: any
  config: any
  policy: Policy
  gateway: WriteGateway
  registry: () => Promise<any>
  readJson: (request: Request) => Promise<any>
  wrap: (handler: (request: Request) => Promise<Response>) => (request: Request) => Promise<Response>
  assertWriteAllowed: (platform: string, project: string) => void
  audit: (event: any) => Promise<any>
  routes: RouteDef[]
}

export function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
}

export function fail(error: any): Response {
  const code = error?.code ?? 'unavailable'
  const status =
    error instanceof PlatformError
      ? code === 'unauthorized'
        ? 401
        : code === 'forbidden'
          ? 403
          : code === 'not_found'
            ? 404
            : code === 'conflict'
              ? 409
              : code === 'invalid' || code === 'unsupported'
                ? 400
                : code === 'rate_limited'
                  ? 429
                  : 502
      : 500
  return jsonResponse({ ok: false, error: { code: String(code), message: String(error?.message ?? error) } }, status)
}

/** Restrict state filters to the values the adapters understand. */
export function parseState(value: unknown, fallback = 'open'): string {
  const text = String(value ?? '') || fallback
  if (!['open', 'closed', 'all'].includes(text)) throw new PlatformError('invalid', `unsupported state filter: ${text}`)
  return text
}

/** Parse a positive integer query parameter with a bounded range; throws before any upstream call. */
export function positiveInt(
  value: unknown,
  name: string,
  { fallback, min = 1, max }: { fallback: number; min?: number; max: number }
): number {
  if (value === undefined || value === null || value === '') return fallback
  const n = Number(value)
  if (!Number.isInteger(n) || n < min || n > max) throw new PlatformError('invalid', `${name} must be an integer between ${min} and ${max}`)
  return n
}

export function required(source: any, names: string[]): Record<string, any> {
  const out: Record<string, any> = {}
  for (const name of names) {
    const value = typeof source?.get === 'function' ? source.get(name) : source?.[name]
    if (value === undefined || value === null || value === '') throw new PlatformError('invalid', `${name} is required`)
    out[name] = value
  }
  return out
}
