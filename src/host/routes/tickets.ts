/** Ticket-engine HTTP routes: durable queue + worker-session control. */
import { PlatformError } from '../platforms/errors.ts'
import {
  ticketPolicy,
  ticketRepoList,
  listTickets,
  getTicket,
  createTicket,
  cancelTicket,
  retryTicket,
  queueTicketRun,
  pollTicketRepo,
  pollTicketTriggers,
  needsApproval,
  approveTicket,
  unmetDependencies,
  archiveTicketSessions,
  reworkTicket,
  createEpic,
  listEpics,
  epicProgress
} from '../services/tickets.ts'
import { safeBaseRef, validTicketProject } from '../domain/ticket-policy.ts'
import { PLATFORM_IDS } from '../../shared/platforms-meta.ts'
import { PREFIX, jsonResponse, type RouteContext } from './context.ts'
import { sendTicketMessage } from '../services/session-message.ts'
import { anydevResolve } from '../services/anydev-link.ts'
import { requestHelp, answerHelp } from '../services/tickets.ts'
import { readRouterState, ensureRouter } from '../services/router.ts'
import { submitPlan } from '../services/planner.ts'
import { buildAttentionInbox, markInboxRead } from '../services/inbox.ts'
import { refreshTicketPr } from '../services/pr-reflow.ts'
import { buildHealth } from '../services/health.ts'

/**
 * Register the /ticket* routes on the shared route list. Every route needs ticketsEnabled;
 * every mutating entry point (create / run / retry / poll) also goes through the same
 * writeEnabled + allowRepos gate as platform writes, and honours dryRun without side effects.
 * ticket/cancel is deliberately NOT gated: stopping a running worker is a safety action.
 */
export function registerTicketRoutes(r: RouteContext): void {
  const { routes, ctx, config, readJson, wrap, audit, assertWriteAllowed, gateway } = r

  /** dryRun (config dryRun or body.dryRun): validate only, return a plan, never mutate. */
  function dryRunPlan(plan: unknown) {
    return { dryRun: true, executed: false, plan }
  }

  /** The write gate for one ticket target. project/platform come from the request or the ticket. */
  function gate(platform: unknown, project: unknown): void {
    assertWriteAllowed(String(platform ?? ''), String(project ?? ''))
  }
  function assertTicketsEnabled() {
    const tickets = ticketPolicy(config)
    if (!tickets.enabled)
      throw new PlatformError(
        'forbidden',
        'ticket engine is disabled: set ticketsEnabled=true in the dsh-tracker config (DSH 设置 → 项目追踪 → 工单引擎)'
      )
    return tickets
  }

  routes.push({
    path: `${PREFIX}/tickets`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const state = String(url.searchParams.get('state') ?? '')
      if (state && !['queued', 'running', 'waiting_input', 'done', 'failed', 'cancelled', 'skipped'].includes(state)) {
        throw new PlatformError('invalid', 'state must be one of: queued, running, waiting_input, done, failed, cancelled, skipped')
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

  // Read-only lookup for the ticket create form: resolve envId/execHandle through dsh-anydev's
  // resolve route so the UI can auto-fill execHandle and show status / auto-sleep countdown.
  routes.push({
    path: `${PREFIX}/execution/resolve`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const envId = body?.envId === undefined || body?.envId === null ? '' : String(body.envId).trim().slice(0, 200)
      const execHandle = body?.execHandle === undefined || body?.execHandle === null ? '' : String(body.execHandle).trim().slice(0, 300)
      if (!envId && !execHandle) throw new PlatformError('invalid', 'envId or execHandle is required')
      const result = await anydevResolve(ctx, { envId, execHandle })
      return jsonResponse({ ok: true, value: result })
    })
  })

  routes.push({
    path: `${PREFIX}/ticket/create`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      // Validate the target first so a malformed request is a 400, not a misleading 403.
      if (!PLATFORM_IDS.includes(body.platform) || !validTicketProject(body.project, body.platform)) {
        throw new PlatformError('invalid', 'ticket needs platform (' + PLATFORM_IDS.join('|') + ') and project (owner/repo)')
      }
      if (body.baseRef !== undefined && body.baseRef !== null && body.baseRef !== '' && !safeBaseRef(body.baseRef)) {
        throw new PlatformError('invalid', 'baseRef must be a plain branch/remote ref like origin/main')
      }
      gate(body.platform, body.project)
      // dryRun (config-level or per-request): validate and return a plan only — never write tickets.json.
      const created = await createTicket(ctx, config, gateway.isDryRun(body) ? { ...body, dryRun: true } : body)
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
      gate(ticket.platform, ticket.project)
      if (ticket.state !== 'queued') throw new PlatformError('conflict', 'ticket ' + id + ' is ' + ticket.state + ', not queued')
      if (body.force !== true) {
        const unmet = await unmetDependencies(ctx, config, id)
        if (unmet.length)
          throw new PlatformError(
            'conflict',
            'ticket ' + id + ' depends on incomplete ticket(s): ' + unmet.join(', ') + ' (use force: true to run anyway)'
          )
      }
      if (gateway.isDryRun(body)) {
        return jsonResponse({
          ok: true,
          value: dryRunPlan({
            action: 'ticket.run',
            ticketId: id,
            platform: ticket.platform,
            project: ticket.project,
            ...(needsApproval(ticket)
              ? { requiresApproval: true, note: 'mention-triggered ticket: running it is the explicit approval' }
              : {}),
            willStartWorker: true
          })
        })
      }
      // Explicit run (UI Run button / API / tool) is the human approval step for a mention ticket.
      if (needsApproval(ticket)) await approveTicket(ctx, config, id)
      const scheduling = queueTicketRun(ctx, config, id)
      // accepted for background execution, not a claim that the worker started or succeeded.
      return jsonResponse(
        { ok: true, value: { id, accepted: true, scheduled: true, alreadyScheduled: scheduling.alreadyScheduled === true } },
        202
      )
    })
  })

  routes.push({
    path: `${PREFIX}/ticket/sessions/archive`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      if (gateway.isDryRun(body)) {
        return jsonResponse({ ok: true, value: await archiveTicketSessions(ctx, config, { dryRun: true }) })
      }
      const value = await archiveTicketSessions(ctx, config)
      try {
        await audit({
          action: 'ticket.sessions.archive',
          platform: '',
          project: '',
          outcome: 'ok',
          summary: 'archived ' + value.archived + '/' + value.total + ' historical worker sessions'
        })
      } catch {}
      return jsonResponse({ ok: true, value })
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
      const ticket = await getTicket(ctx, config, id)
      gate(ticket.platform, ticket.project)
      if (gateway.isDryRun(body)) {
        return jsonResponse({
          ok: true,
          value: dryRunPlan({
            action: 'ticket.retry',
            ticketId: id,
            state: ticket.state,
            platform: ticket.platform,
            project: ticket.project
          })
        })
      }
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
      // The poll only reads upstream and enqueues; still reject when the targets are not writable.
      if (body.platform || body.project) {
        gate(String(body.platform ?? ''), String(body.project ?? ''))
      } else {
        for (const repo of ticketRepoList(config)) gate(repo.platform, repo.project)
      }
      if (gateway.isDryRun(body)) {
        return jsonResponse({
          ok: true,
          value: dryRunPlan({
            action: 'ticket.poll',
            target: body.platform || body.project ? { platform: body.platform, project: body.project } : 'all ticketRepos'
          })
        })
      }
      let result
      if (body.platform && body.project) {
        result = await pollTicketRepo(ctx, config, { platform: String(body.platform), project: String(body.project) })
      } else {
        result = await pollTicketTriggers(ctx, config)
      }
      if (result.created > 0) {
        try {
          await audit({
            action: 'ticket.poll',
            platform: '',
            project: '',
            outcome: 'ok',
            summary: 'enqueued ' + result.created + ' ticket(s)'
          })
        } catch {}
      }
      return jsonResponse({ ok: true, value: result })
    })
  })

  routes.push({
    path: `${PREFIX}/ticket/message`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      const id = String(body.id ?? body.ticketId ?? '')
      const message = String(body.message ?? '')
      if (!id) throw new PlatformError('invalid', 'id is required')
      const ticket = await getTicket(ctx, config, id)
      gate(ticket.platform, ticket.project)
      if (gateway.isDryRun(body)) {
        return jsonResponse({
          ok: true,
          value: dryRunPlan({ action: 'ticket.message', ticketId: id, ticketState: ticket.state, accepted: false, willSteer: true })
        })
      }
      const result = await sendTicketMessage(ctx, config, id, message, {
        requestId: body.requestId ? String(body.requestId) : undefined,
        clientTimeZone: typeof body.clientTimeZone === 'string' ? body.clientTimeZone : undefined
      })
      try {
        await audit({
          action: 'ticket.message',
          platform: ticket.platform,
          project: ticket.project,
          number: ticket.number ?? null,
          outcome: 'ok',
          summary: 'steer accepted for ' + id + ' (' + result.messageId + ')'
        })
      } catch {}
      return jsonResponse({ ok: true, value: result })
    })
  })

  // Worker help: requestHelp records a structured help request and moves the ticket to waiting_input;
  // when the Router session is enabled it also sends the [HELP] message to it.
  routes.push({
    path: `${PREFIX}/ticket/help`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      const id = String(body.id ?? body.ticketId ?? '')
      if (!id) throw new PlatformError('invalid', 'id is required')
      const ticket = await getTicket(ctx, config, id)
      gate(ticket.platform, ticket.project)
      const value = await requestHelp(ctx, config, id, {
        question: body.question,
        options: body.options,
        blocking: body.blocking,
        context: body.context,
        sessionId: body.sessionId
      })
      return jsonResponse({ ok: true, value })
    })
  })

  // Answer a waiting ticket: records the answer; the runTicket wait loop steers it into the worker.
  routes.push({
    path: `${PREFIX}/ticket/answer`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      const id = String(body.id ?? body.ticketId ?? '')
      if (!id) throw new PlatformError('invalid', 'id is required')
      const ticket = await getTicket(ctx, config, id)
      gate(ticket.platform, ticket.project)
      const value = await answerHelp(ctx, config, id, String(body.answer ?? body.message ?? ''), { by: body.by })
      return jsonResponse({ ok: true, value })
    })
  })

  // Planning agent: submit a requirement; the per-project planner session breaks it into tickets.
  routes.push({
    path: `${PREFIX}/ticket/plan`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      const targets = Array.isArray(body.targets) ? body.targets : []
      for (const t of targets) {
        if (t && t.platform && t.project) gate(t.platform, t.project)
      }
      let epicId: string | null = null
      if (body.epicId) {
        const existing = await epicProgress(ctx, config, String(body.epicId))
        if (!existing) throw new PlatformError('not_found', 'epic not found: ' + String(body.epicId))
        epicId = String(body.epicId)
      } else if (body.title || body.requirement) {
        const epic = await createEpic(ctx, config, { title: body.title, requirement: String(body.requirement ?? ''), targets })
        epicId = epic.id
      }
      const value = await submitPlan(ctx, config, { requirement: body.requirement, targets, epicId: epicId ?? undefined })
      return jsonResponse({ ok: true, value })
    })
  })

  // Router session info (read-only).
  routes.push({
    path: `${PREFIX}/router`,
    methods: ['GET'],
    requestBody: '',
    fetch: wrap(async () => {
      const policy = ticketPolicy(config)
      // Lazy creation: opening the Router bar in the UI creates the Router session (when enabled).
      if (policy.router.enabled && !policy.router.sessionId) {
        try {
          await ensureRouter(ctx, config)
        } catch {}
      }
      const state = await readRouterState(ctx, config)
      return jsonResponse({
        ok: true,
        value: {
          enabled: policy.router.enabled,
          sessionId: policy.router.sessionId || state?.sessionId || null,
          state,
          leadSessionId: policy.router.leadSessionId || null
        }
      })
    })
  })

  // Attention inbox (read-only aggregation + unread count).
  routes.push({
    path: `${PREFIX}/inbox/attention`,
    methods: ['GET'],
    requestBody: '',
    fetch: wrap(async () => {
      assertTicketsEnabled()
      return jsonResponse({ ok: true, value: await buildAttentionInbox(ctx, config) })
    })
  })
  routes.push({
    path: `${PREFIX}/inbox/read`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      const keys = Array.isArray(body.keys) ? body.keys.map((k: any) => String(k)) : undefined
      return jsonResponse({ ok: true, value: await markInboxRead(ctx, config, keys) })
    })
  })

  // PR refresh (read-only platform access, writes local ticket.pr + events).
  routes.push({
    path: `${PREFIX}/ticket/refresh`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      const id = String(body.id ?? '')
      if (!id) throw new PlatformError('invalid', 'id is required')
      const ticket = await getTicket(ctx, config, id)
      gate(ticket.platform, ticket.project)
      if (gateway.isDryRun(body)) {
        return jsonResponse({ ok: true, value: dryRunPlan({ action: 'ticket.refresh', ticketId: id }) })
      }
      const value = await refreshTicketPr(ctx, config, id)
      return jsonResponse({ ok: true, value })
    })
  })

  // Rework: continue on the existing worktree/branch (new round, not a fresh worktree).
  routes.push({
    path: `${PREFIX}/ticket/rework`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      const id = String(body.id ?? '')
      if (!id) throw new PlatformError('invalid', 'id is required')
      const ticket = await getTicket(ctx, config, id)
      gate(ticket.platform, ticket.project)
      if (gateway.isDryRun(body)) {
        return jsonResponse({ ok: true, value: dryRunPlan({ action: 'ticket.rework', ticketId: id, state: ticket.state }) })
      }
      const t = await reworkTicket(ctx, config, id, { reason: body.reason ? String(body.reason) : '' })
      let scheduled = false
      if (body.run === true) scheduled = queueTicketRun(ctx, config, t.id).scheduled === true
      return jsonResponse({ ok: true, value: { id: t.id, state: t.state, scheduled } })
    })
  })

  // Epics (parent requirements): list / create / progress.
  routes.push({
    path: `${PREFIX}/epics`,
    methods: ['GET'],
    requestBody: '',
    fetch: wrap(async () => {
      assertTicketsEnabled()
      return jsonResponse({ ok: true, value: await listEpics(ctx, config) })
    })
  })
  routes.push({
    path: `${PREFIX}/epic`,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      if (request.method === 'GET') {
        const url = new URL(request.url)
        const id = String(url.searchParams.get('id') ?? '')
        if (!id) throw new PlatformError('invalid', 'id is required')
        const progress = await epicProgress(ctx, config, id)
        if (!progress) throw new PlatformError('not_found', 'epic not found: ' + id)
        return jsonResponse({ ok: true, value: progress })
      }
      const body = await readJson(request)
      if (!body.requirement) throw new PlatformError('invalid', 'requirement is required')
      const epic = await createEpic(ctx, config, { title: body.title, requirement: body.requirement, targets: body.targets })
      return jsonResponse({ ok: true, value: epic })
    })
  })

  // Health & diagnostics (read-only).
  routes.push({
    path: `${PREFIX}/health`,
    methods: ['GET'],
    requestBody: '',
    fetch: wrap(async () => {
      return jsonResponse({ ok: true, value: await buildHealth(ctx, config) })
    })
  })
}
