/**
 * Read-only linkage to dsh-anydev's owner-authenticated /api/dsh-anydev routes.
 *
 * DSH's connection service only exposes `fetch.register` publicly, but every connected Host
 * can build the in-process shared-channel handler via createSharedFetchHandler('/api') and
 * dispatch as its own owner peer (connection.browserPeer). We use that to call anydev's
 * exact Fetch routes without HTTP credentials and without the browser. The call never throws
 * into the ticket pipeline: an absent anydev plugin, a missing route, an unauthenticated CLI
 * or a malformed response all degrade to { found: false, reason }.
 */

export interface AnydevEnvInfo {
  envId: string
  name?: string
  status?: string
  domain?: string
  gitUrl?: string
  execHandle?: string
  execHost?: boolean
  execHostError?: string
  expectedStopTime?: string
  cwd?: string
}

export interface AnydevResolveResult {
  found: boolean
  auth?: string
  env?: AnydevEnvInfo
  /** Human-readable reason when the resolve could not be performed (anydev absent, route missing, bad response). */
  reason?: string
}

function service(ctx: any, name: string): any {
  try {
    return typeof ctx?.get === 'function' ? ctx.get(name) : ctx?.[name]
  } catch {
    return undefined
  }
}

/** Build an owner-peer dispatcher for the shared /api channel, or null when connection does not offer it. */
function apiDispatcher(ctx: any): ((request: Request) => Promise<Response>) | null {
  const connection = service(ctx, 'connection')
  if (!connection || typeof connection.createSharedFetchHandler !== 'function') return null
  const peer = connection.browserPeer
  if (!peer) return null
  let handler: any
  try {
    handler = connection.createSharedFetchHandler('/api')
  } catch {
    return null
  }
  if (!handler || typeof handler.fetch !== 'function') return null
  return (request: Request) => handler.fetch(request, peer)
}

/**
 * Resolve one anydev environment by envId or execHandle through anydev's read-only route.
 * Returns { found: false, reason } when anydev is not installed, not authenticated, or the
 * environment is unknown — never throws.
 */
export async function anydevResolve(ctx: any, query: { envId?: string; execHandle?: string } = {}): Promise<AnydevResolveResult> {
  const envId = String(query.envId ?? '').trim()
  const execHandle = String(query.execHandle ?? '').trim()
  if (!envId && !execHandle) return { found: false, reason: 'envId or execHandle is required' }
  const dispatch = apiDispatcher(ctx)
  if (!dispatch) return { found: false, reason: 'DSH connection service is unavailable' }
  const qs = new URLSearchParams()
  if (envId) qs.set('envId', envId)
  if (execHandle) qs.set('execHandle', execHandle)
  let response: Response
  try {
    response = await dispatch(new Request('http://dsh.local/api/dsh-anydev/resolve?' + qs.toString(), { method: 'GET' }))
  } catch (error: any) {
    return { found: false, reason: 'anydev resolve failed: ' + String(error?.message ?? error).slice(0, 200) }
  }
  if (response.status === 404) return { found: false, reason: 'dsh-anydev is not installed or its resolve route is not registered' }
  let body: any = null
  try {
    body = await response.json()
  } catch {
    return { found: false, reason: 'anydev resolve returned a non-JSON response (HTTP ' + response.status + ')' }
  }
  if (!response.ok || body?.ok === false) {
    const message = body?.error?.message || 'HTTP ' + response.status
    const code = body?.error?.code || ''
    return { found: false, reason: 'anydev resolve error' + (code ? ' (' + code + ')' : '') + ': ' + String(message).slice(0, 200) }
  }
  const value = body?.value
  if (!value || typeof value !== 'object') return { found: false, reason: 'anydev resolve returned an empty payload' }
  if (value.found !== true) {
    return {
      found: false,
      auth: typeof value.auth === 'string' ? value.auth : undefined,
      reason:
        typeof value.reason === 'string'
          ? value.reason
          : value.auth && value.auth !== 'authenticated'
            ? 'anydev is not authenticated'
            : 'environment not found'
    }
  }
  const env: AnydevEnvInfo = {
    envId: String(value.envId ?? ''),
    ...(value.name ? { name: String(value.name) } : {}),
    ...(value.status ? { status: String(value.status) } : {}),
    ...(value.domain ? { domain: String(value.domain) } : {}),
    ...(value.gitUrl ? { gitUrl: String(value.gitUrl) } : {}),
    ...(value.execHandle ? { execHandle: String(value.execHandle) } : {}),
    execHost: value.execHost === true,
    ...(value.execHostError ? { execHostError: String(value.execHostError) } : {}),
    ...(value.expectedStopTime ? { expectedStopTime: String(value.expectedStopTime) } : {}),
    ...(value.cwd ? { cwd: String(value.cwd) } : {})
  }
  return { found: true, auth: typeof value.auth === 'string' ? value.auth : undefined, env }
}

/** Read-only: list tickets on one anydev environment via anydev's GET /api/dsh-anydev/tickets route. */
export async function anydevTickets(
  ctx: any,
  query: { envId?: string; execHandle?: string } = {}
): Promise<{ ok: boolean; tickets?: any[]; reason?: string }> {
  const qs = new URLSearchParams()
  if (query.envId) qs.set('envId', query.envId)
  if (query.execHandle) qs.set('execHandle', query.execHandle)
  const dispatch = apiDispatcher(ctx)
  if (!dispatch) return { ok: false, reason: 'DSH connection service is unavailable' }
  try {
    const response = await dispatch(new Request('http://dsh.local/api/dsh-anydev/tickets?' + qs.toString(), { method: 'GET' }))
    if (!response.ok) return { ok: false, reason: 'anydev tickets route HTTP ' + response.status }
    const body: any = await response.json()
    if (body?.ok === false) return { ok: false, reason: String(body?.error?.message ?? 'anydev tickets error') }
    return { ok: true, tickets: Array.isArray(body?.value?.tickets) ? body.value.tickets : [] }
  } catch (error: any) {
    return { ok: false, reason: String(error?.message ?? error).slice(0, 200) }
  }
}
