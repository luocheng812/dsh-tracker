/** Minimal flow routes (#6): start a flow from an issue, and read a live flow summary. */
import { PlatformError } from './platforms/errors.js'
import { ticketPolicy, validTicketProject } from './ticket-policy.js'
import { createTicket, getTicket, listTickets } from './tickets.js'
import { queueTicketRun } from './tickets.js'
import { buildFlow, loadFlow } from './flows.js'

/** Build the instruction a worker receives from an issue + its recent comments. */
export function flowInstruction(issue, comments = []) {
  const parts = ['## Issue #' + issue.number + ' ' + issue.title, '', String(issue.body ?? '').trim()]
  const list = Array.isArray(comments) ? comments : (comments?.items ?? [])
  if (list.length) {
    parts.push('', '### 最近评论（' + list.length + '）')
    for (const c of list.slice(-10))
      parts.push(
        '- @' + (c.author?.login ?? '?') + ' · ' + (c.createdAt ?? ''),
        '  ' +
          String(c.body ?? '')
            .replace(/\n/g, '\n  ')
            .slice(0, 800)
      )
  }
  return parts.join('\n').slice(0, 4000)
}

export function registerFlowRoutes({ routes, ctx, config, readJson, wrap, jsonResponse, audit, PREFIX, assertWriteAllowed, isDryRun, registry }) {
  routes.push({
    path: `${PREFIX}/flow`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const id = String(url.searchParams.get('id') ?? '')
      let ticket = null
      if (id) ticket = await getTicket(ctx, config, id)
      else {
        const platform = String(url.searchParams.get('platform') ?? '')
        const project = String(url.searchParams.get('project') ?? '')
        const number = String(url.searchParams.get('number') ?? '')
        if (!platform || !project || !number) throw new PlatformError('invalid', 'flow needs id, or platform + project + number (the issue)')
        const items = await listTickets(ctx, config, { limit: 500 })
        const matches = items.items.filter((t) => t.platform === platform && t.project === project && String(t.number ?? '') === number)
        ticket = matches[0] ?? null
      }
      if (!ticket) return jsonResponse({ ok: true, value: buildFlow(null) })
      const reg = await registry()
      const adapter = reg.adapters.find((a) => a.platform === ticket.platform) ?? null
      return jsonResponse({ ok: true, value: await loadFlow(adapter, ticket) })
    })
  })

  routes.push({
    path: `${PREFIX}/flow/start`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const tickets = ticketPolicy(config)
      if (!tickets.enabled) throw new PlatformError('forbidden', 'ticket engine is disabled: set ticketsEnabled=true in the dsh-tracker config')
      const body = await readJson(request)
      if (!['github', 'gitee'].includes(body.platform) || !validTicketProject(body.project)) {
        throw new PlatformError('invalid', 'flow_start needs platform (github|gitee) and project (owner/repo)')
      }
      assertWriteAllowed(String(body.platform), String(body.project))
      const number = body.number === undefined || body.number === null || body.number === '' ? '' : String(body.number)
      if (!/^\d+$/.test(number)) throw new PlatformError('invalid', 'number (the issue number) is required for flow_start')
      if (isDryRun(body)) {
        return jsonResponse({
          ok: true,
          value: {
            dryRun: true,
            executed: false,
            plan: {
              action: 'flow.start',
              platform: String(body.platform),
              project: String(body.project),
              number,
              dir: body.dir ?? null,
              willQueue: true,
              willStartWorker: body.run === true
            }
          }
        })
      }
      const reg = await registry()
      const adapter = reg.byPlatform(String(body.platform))
      const ref = { platform: String(body.platform), host: String(body.platform) === 'github' ? 'github.com' : 'gitee.com', path: String(body.project), id: String(body.project) }
      const issue = await adapter.getIssue(ref, number)
      if (issue.state !== 'open') throw new PlatformError('conflict', 'issue #' + number + ' is ' + issue.state + ', not open')
      const comments = typeof adapter.listIssueComments === 'function' ? await adapter.listIssueComments(ref, number, { page: 1, limit: 30 }).catch(() => null) : null
      const created = await createTicket(ctx, config, {
        platform: String(body.platform),
        project: String(body.project),
        number,
        title: issue.title,
        instruction: flowInstruction(issue, comments),
        issueUrl: issue.webUrl ?? '',
        instructionSource: 'flow-issue',
        dir: body.dir,
        trigger: 'manual',
        triggerKey: 'flow:' + body.platform + ':' + body.project + '#' + number
      })
      const ticket = created.ticket
      let started = false
      if (!created.replayed && body.run === true && ticket.state === 'queued') started = queueTicketRun(ctx, config, ticket.id).scheduled === true
      try {
        await audit({
          action: 'flow.start',
          platform: String(body.platform),
          project: String(body.project),
          number,
          outcome: 'ok',
          summary: 'flow ticket ' + ticket.id + (started ? ' (queued for worker)' : '')
        })
      } catch {}
      return jsonResponse(
        { ok: true, value: { flow: buildFlow(ticket, { issue }), ticketId: ticket.id, replayed: created.replayed === true, started } },
        created.replayed ? 200 : 201
      )
    })
  })
}
