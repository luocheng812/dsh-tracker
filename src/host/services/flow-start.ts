/** Flow start service: open issue → deduped ticket (optional immediate worker). Shared by HTTP route and tracker tool. */
import { PlatformError } from '../platforms/errors.ts'
import { safeBaseRef, ticketPolicy, validTicketProject } from '../domain/ticket-policy.ts'
import { createTicket } from './tickets.ts'
import { queueTicketRun } from './tickets.ts'
import { buildFlow } from '../domain/flows.ts'
import { PLATFORM_META, PLATFORM_IDS } from '../../shared/platforms-meta.ts'
import type { WriteGateway } from './writegateway.ts'

/** Build the instruction a worker receives from an issue + its recent comments. */
export function flowInstruction(issue: any, comments: any = []): string {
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

export interface FlowStartDeps {
  ctx: any
  config: any
  registry: () => Promise<any>
  gateway: WriteGateway
  audit: (event: any) => Promise<any>
}

export interface FlowStartBody {
  platform?: string
  project?: string
  number?: unknown
  dir?: string | null
  baseRef?: string | null
  run?: boolean
}

/** Start a flow from an OPEN issue. dryRun returns a plan without writing tickets. */
export async function startFlow(deps: FlowStartDeps, body: FlowStartBody): Promise<any> {
  const { ctx, config } = deps
  const tickets = ticketPolicy(config)
  if (!tickets.enabled) throw new PlatformError('forbidden', 'ticket engine is disabled: set ticketsEnabled=true in the dsh-tracker config')
  if (!body?.platform || !PLATFORM_IDS.includes(body.platform as any) || !validTicketProject(body.project, body.platform)) {
    throw new PlatformError('invalid', 'flow_start needs platform (' + PLATFORM_IDS.join('|') + ') and project (owner/repo)')
  }
  const platform = String(body.platform)
  const project = String(body.project)
  deps.gateway.assertWriteAllowed(platform, project)
  const number = body.number === undefined || body.number === null || body.number === '' ? '' : String(body.number)
  if (!/^\d+$/.test(number)) throw new PlatformError('invalid', 'number (the issue number) is required for flow_start')
  if (body.baseRef !== undefined && body.baseRef !== null && body.baseRef !== '' && !safeBaseRef(body.baseRef)) {
    throw new PlatformError('invalid', 'baseRef must be a plain branch/remote ref like origin/main')
  }
  if (deps.gateway.isDryRun(body)) {
    return {
      dryRun: true,
      executed: false,
      plan: {
        action: 'flow.start',
        platform,
        project,
        number,
        dir: body.dir ?? null,
        ...(safeBaseRef(body.baseRef) ? { baseRef: safeBaseRef(body.baseRef) } : {}),
        willQueue: true,
        willStartWorker: body.run === true
      }
    }
  }
  const reg = await deps.registry()
  const adapter = reg.byPlatform(platform)
  const host = PLATFORM_META[platform as keyof typeof PLATFORM_META]?.host ?? ''
  const ref = { platform, host, path: project, id: project }
  const issue = await adapter.getIssue(ref, number)
  if (issue.state !== 'open') throw new PlatformError('conflict', 'issue #' + number + ' is ' + issue.state + ', not open')
  const comments =
    typeof adapter.listIssueComments === 'function'
      ? await adapter.listIssueComments(ref, number, { page: 1, limit: 30 }).catch(() => null)
      : null
  const created = await createTicket(ctx, config, {
    platform,
    project,
    number,
    title: issue.title,
    instruction: flowInstruction(issue, comments),
    issueUrl: issue.webUrl ?? '',
    instructionSource: 'flow-issue',
    dir: body.dir,
    baseRef: body.baseRef,
    trigger: 'manual',
    triggerKey: 'flow:' + platform + ':' + project + '#' + number
  })
  const ticket = created.ticket
  let started = false
  if (!created.replayed && body.run === true && ticket.state === 'queued')
    started = queueTicketRun(ctx, config, ticket.id).scheduled === true
  try {
    await deps.audit({
      action: 'flow.start',
      platform,
      project,
      number,
      outcome: 'ok',
      summary: 'flow ticket ' + ticket.id + (started ? ' (queued for worker)' : '')
    })
  } catch {}
  return { flow: buildFlow(ticket, { issue }), ticketId: ticket.id, replayed: created.replayed === true, started }
}
