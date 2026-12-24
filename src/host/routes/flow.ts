/** Minimal flow routes: start a flow from an issue, and read a live flow summary. */
import { PlatformError } from '../platforms/errors.ts'
import { validTicketProject } from '../domain/ticket-policy.ts'
import { getTicket, listTickets } from '../services/tickets.ts'
import { buildFlow, loadFlow } from '../domain/flows.ts'
import { startFlow } from '../services/flow-start.ts'
import { PREFIX, jsonResponse, type RouteContext } from './context.ts'

export { flowInstruction } from '../services/flow-start.ts'

export function registerFlowRoutes(r: RouteContext): void {
  const { routes, ctx, config, readJson, wrap, audit, registry, gateway } = r

  routes.push({
    path: `${PREFIX}/flow`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const id = String(url.searchParams.get('id') ?? '')
      let ticket: any = null
      if (id) ticket = await getTicket(ctx, config, id)
      else {
        const platform = String(url.searchParams.get('platform') ?? '')
        const project = String(url.searchParams.get('project') ?? '')
        const number = String(url.searchParams.get('number') ?? '')
        if (!platform || !project || !number)
          throw new PlatformError('invalid', 'flow needs id, or platform + project + number (the issue)')
        const items = await listTickets(ctx, config, { limit: 500 })
        const matches = items.items.filter(
          (t: any) => t.platform === platform && t.project === project && String(t.number ?? '') === number
        )
        ticket = matches[0] ?? null
      }
      if (!ticket) return jsonResponse({ ok: true, value: buildFlow(null) })
      const reg = await registry()
      const adapter = reg.adapters.find((a: any) => a.platform === ticket.platform) ?? null
      return jsonResponse({ ok: true, value: await loadFlow(adapter, ticket) })
    })
  })

  routes.push({
    path: `${PREFIX}/flow/start`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const value = await startFlow({ ctx, config, registry, gateway, audit }, body)
      return jsonResponse({ ok: true, value }, value?.replayed ? 200 : 201)
    })
  })

  void validTicketProject
}
