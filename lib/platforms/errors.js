/** Platform errors and shared redaction. No token ever appears in a user-facing message. */

export class PlatformError extends Error {
  /**
   * @param {string} code one of unauthorized | forbidden | not_found | conflict | rate_limited | unavailable | unsupported | invalid | invalid_response
   * @param {string} message safe, token-free description
   * @param {{httpStatus?: number, retryable?: boolean, platform?: string}} [extra]
   */
  constructor(code, message, extra = {}) {
    super(message)
    this.name = 'PlatformError'
    this.code = code
    this.httpStatus = extra.httpStatus ?? null
    this.retryable = extra.retryable ?? (code === 'unavailable' || code === 'rate_limited')
    this.platform = extra.platform ?? null
  }
}

/** Map an HTTP status to one of our stable error codes. */
export function codeFromStatus(status) {
  if (status === 401) return 'unauthorized'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not_found'
  if (status === 409 || status === 422) return 'conflict'
  if (status === 429) return 'rate_limited'
  return status >= 500 ? 'unavailable' : 'invalid'
}

/** Remove token-ish material from a message; even platform errors are not trusted to be clean. */
export function redact(text) {
  return String(text ?? '')
    .replace(/(access_token|private_token|token)=([^&\s]+)/gi, '$1=***')
    .replace(/(Bearer|token)\s+[A-Za-z0-9._-]+/gi, '$1 ***')
    .replace(/[a-f0-9]{40,}/gi, '***')
}

/** Normalize unknown thrown values into PlatformError without leaking secrets. */
export function toPlatformError(error, platform) {
  if (error instanceof PlatformError) return error
  const message = redact(error?.message ?? error)
  return new PlatformError('unavailable', message || 'request failed', { platform })
}
