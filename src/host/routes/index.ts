/** HTTP routes for the Project tracker Host plugin. Every route needs the DSH login (owner-authenticated). */
import { PlatformError } from '../platforms/errors.ts'
import { createWriteGateway } from '../services/writegateway.ts'
import { buildRegistry, defaultLoadAccounts, policyOf } from '../services/policy.ts'
import { PREFIX, fail, jsonResponse, type RouteContext, type RouteDef, type WriteGateway } from './context.ts'
import { registerRemoteRoutes } from './remote.ts'
import { registerLocalRoutes } from './local.ts'
import { registerSettingsRoutes } from './settings.ts'
import { registerTicketRoutes } from './tickets.ts'
import { registerFlowRoutes } from './flow.ts'
import type { Policy } from '../../shared/contracts.ts'

export { PREFIX, jsonResponse, splitProject, fail, pathId, parseState, positiveInt, required } from './context.ts'

export interface CreateRoutesOptions {
  ctx: any
  config?: any
  loadAccounts?: () => Promise<any[]>
  fetchImpl?: typeof fetch
}

/** Build every route (remote, local, settings, tickets, flows) bound to one context/config. */
export function createRoutes({ ctx, config = {}, loadAccounts, fetchImpl = globalThis.fetch }: CreateRoutesOptions): {
  routes: RouteDef[]
  policy: Policy
  PREFIX: string
  gateway: WriteGateway
} {
  const policy = policyOf(config)
  const gateway = createWriteGateway({ ctx, config, policy })
  const getAccounts = loadAccounts ?? (() => defaultLoadAccounts(ctx, config))

  async function registry() {
    return buildRegistry(await getAccounts(), policy, { fetchImpl })
  }

  async function readJson(request: Request): Promise<any> {
    try {
      return await request.json()
    } catch {
      throw new PlatformError('invalid', 'request body must be valid JSON')
    }
  }

  /**
   * Defense in depth for cookie-authenticated browser sessions: refuse cross-site
   * mutations even if the shared Host channel were to accept the session cookie.
   */
  function assertSameSite(request: Request): void {
    if (request.method === 'GET' || request.method === 'HEAD') return
    if (request.headers.get('sec-fetch-site') === 'cross-site') {
      throw new PlatformError('forbidden', 'cross-site write requests are not allowed')
    }
  }

  function wrap(handler: (request: Request) => Promise<Response>): (request: Request) => Promise<Response> {
    return async (request: Request) => {
      try {
        assertSameSite(request)
        return await handler(request)
      } catch (error) {
        return fail(error)
      }
    }
  }

  const routes: RouteDef[] = []
  const context: RouteContext = {
    ctx,
    config,
    policy,
    gateway,
    registry,
    readJson,
    wrap,
    assertWriteAllowed: gateway.assertWriteAllowed,
    audit: gateway.audit,
    routes
  }
  registerRemoteRoutes(context)
  registerLocalRoutes(context)
  registerSettingsRoutes(context)
  registerTicketRoutes(context)
  registerFlowRoutes(context)
  return { routes, policy, PREFIX, gateway }
}

/** Register every route on the DSH connection service; returns a disposer list. */
export function installRoutes(ctx: any, config: any = {}, options: Partial<CreateRoutesOptions> = {}) {
  const connection = typeof ctx.get === 'function' ? ctx.get('connection') : ctx.connection
  if (!connection || typeof connection.fetch?.register !== 'function') return []
  const { routes } = createRoutes({ ctx, config, ...options })
  return routes.map((route) => ctx.effect(() => connection.fetch.register(route), `dsh-tracker: ${route.path}`))
}

export { jsonResponse as okResponse }
