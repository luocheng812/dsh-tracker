/** M2 ticket-engine HTTP routes: durable queue + worker-session control. Extracted from routes.js. */
import { PlatformError } from './platforms/errors.js'
import { ticketPolicy, listTickets, getTicket, createTicket, cancelTicket, retryTicket, queueTicketRun, pollTicketRepo, pollTicketTriggers } from './tickets.js'

/**
 * Register the /ticket* routes on the shared route list. Every route needs ticketsEnabled;
 * creating/running/polling still goes through the ticket engine's own queue and policy checks.
 */
export function registerTicketRoutes({ routes, ctx, config, readJson, wrap, jsonResponse, audit, PREFIX }) {
  function assertTicketsEnabled() {
    const tickets = ticketPolicy(config)
    if (!tickets.enabled) throw new PlatformError('forbidden', 'ticket engine is disabled: set ticketsEnabled=true in the dsh-tracker config (DSH 设置 → 项目追踪 → 工单引擎)')
    return tickets
  }

  routes.push({
    path: `${PREFIX}/tickets`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const state = String(url.searchParams.get('state') ?? '')
      if (state && !['queued', 'running', 'done', 'failed', 'cancelled', 'skipped'].includes(state)) {
        throw new PlatformError('invalid', 'state must be one of: queued, running, done, failed, cancelled, skipped')
      }
      const value = await listTickets(ctx, config, { state, limit: url.searchParams.get('limit') || 100 })
      return jsonResponse({ ok: true, value: { ...value, enabled: ticketPolicy(config).enabled, policy: ticketPolicy(config) } })
    })
  })

  routes.push({
    path: `${PREFIX}/ticket`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const id = String(url.searchParams.get('id') ?? '')
      if (!id) throw new PlatformError('invalid', 'id is required')
      return jsonResponse({ ok: true, value: await getTicket(ctx, config, id) })
    })
  })

  routes.push({
    path: `${PREFIX}/ticket/create`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      const created = await createTicket(ctx, config, body)
      if (created.dryRun === true) {
        // A dry-run is a plan only: no queue record exists that a pump or worker could pick up.
        try {
          await audit({
            action: 'ticket.create',
            platform: created.plan.platform,
            project: created.plan.project,
            number: created.plan.number ?? null,
            outcome: 'dry_run',
            summary: 'ticket.create dry-run plan only'
          })
        } catch {}
        return jsonResponse({ ok: true, value: created })
      }
      const { ticket, replayed } = created
      try {
        await audit({
          action: 'ticket.create',
          platform: ticket.platform,
          project: ticket.project,
          number: ticket.number,
          outcome: 'ok',
          summary: 'ticket ' + ticket.id + ' (' + ticket.trigger + ')'
        })
      } catch {}
      return jsonResponse({ ok: true, value: { ...ticket, replayed } }, replayed ? 200 : 201)
    })
  })

  routes.push({
    path: `${PREFIX}/ticket/run`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      const id = String(body.id ?? '')
      if (!id) throw new PlatformError('invalid', 'id is required')
      const ticket = await getTicket(ctx, config, id)
      if (ticket.state !== 'queued') throw new PlatformError('conflict', 'ticket ' + id + ' is ' + ticket.state + ', not queued')
      const scheduling = queueTicketRun(ctx, config, id)
      // `scheduled` means accepted for background execution, not that the worker has started or succeeded.
      // Completion and failures are reported on the ticket itself (state / error / warning).
      return jsonResponse({ ok: true, value: { id, accepted: true, scheduled: true, alreadyScheduled: scheduling.alreadyScheduled === true } }, 202)
    })
  })

  routes.push({
    path: `${PREFIX}/ticket/cancel`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      const id = String(body.id ?? '')
      if (!id) throw new PlatformError('invalid', 'id is required')
      return jsonResponse({ ok: true, value: await cancelTicket(ctx, config, id) })
    })
  })

  routes.push({
    path: `${PREFIX}/ticket/retry`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      const id = String(body.id ?? '')
      if (!id) throw new PlatformError('invalid', 'id is required')
      return jsonResponse({ ok: true, value: await retryTicket(ctx, config, id) })
    })
  })

  routes.push({
    path: `${PREFIX}/ticket/poll`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      let result
      if (body.platform && body.project) {
        result = await pollTicketRepo(ctx, config, { platform: String(body.platform), project: String(body.project) })
      } else {
        result = await pollTicketTriggers(ctx, config)
      }
      if (result.created > 0) {
        try {
          await audit({ action: 'ticket.poll', platform: '', project: '', outcome: 'ok', summary: 'enqueued ' + result.created + ' ticket(s)' })
        } catch {}
      }
      return jsonResponse({ ok: true, value: result })
    })
  })
}
