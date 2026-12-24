/** Platform errors and shared redaction. No token ever appears in a user-facing message. */
import type { ErrorCode } from '../../shared/contracts.ts'

export class PlatformError extends Error {
  code: ErrorCode
  httpStatus: number | null
  retryable: boolean
  platform: string | null

  constructor(code: ErrorCode, message: string, extra: { httpStatus?: number; retryable?: boolean; platform?: string } = {}) {
    super(message)
    this.name = 'PlatformError'
    this.code = code
    this.httpStatus = extra.httpStatus ?? null
    this.retryable = extra.retryable ?? (code === 'unavailable' || code === 'rate_limited')
    this.platform = extra.platform ?? null
  }
}

/** Map an HTTP status to one of our stable error codes. */
export function codeFromStatus(status: number): ErrorCode {
  if (status === 401) return 'unauthorized'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not_found'
  if (status === 409 || status === 422) return 'conflict'
  if (status === 429) return 'rate_limited'
  return status >= 500 ? 'unavailable' : 'invalid'
}

/** Remove token-ish material from a message; even platform errors are not trusted to be clean. */
export function redact(text: unknown): string {
  return String(text ?? '')
    .replace(/(access_token|private_token|token)=([^&\s]+)/gi, '$1=***')
    .replace(/(Bearer|token)\s+[A-Za-z0-9._-]+/gi, '$1 ***')
    .replace(/[a-f0-9]{40,}/gi, '***')
}

/** Normalize unknown thrown values into PlatformError without leaking secrets. */
export function toPlatformError(error: any, platform?: string): PlatformError {
  if (error instanceof PlatformError) return error
  const message = redact(error?.message ?? error)
  return new PlatformError('unavailable', message || 'request failed', platform ? { platform } : {})
}
