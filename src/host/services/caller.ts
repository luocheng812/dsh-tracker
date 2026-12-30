/**
 * Tool-caller identity and per-action authorization for the tracker tool.
 *
 * DSH's tool execute(args, exec) exposes the calling Agent as exec.agent.id (the SessionId).
 * Audit/automation callers (HTTP routes, tests) have no exec.agent and are treated as the
 * owner/human. Worker sessions (any ticket's sessionId) and the Router session have narrower
 * rights: a worker may only help its own ticket; the Router may only answer waiting tickets.
 */
import { PlatformError } from '../platforms/errors.ts'
import { ticketPolicy } from '../domain/ticket-policy.ts'
import { readState } from './ticket-store.ts'
import { readRouterState } from './router.ts'
import { readPlanners } from './planner.ts'

/** Calling session id, or '' for an owner/human caller (HTTP route, test, etc.). */
export function callerSessionId(exec: any): string {
  const id = exec && exec.agent && exec.agent.id
  return id === undefined || id === null ? '' : String(id)
}

function service(ctx: any, name: string): any {
  try {
    return typeof ctx?.get === 'function' ? ctx.get(name) : ctx?.[name]
  } catch {
    return undefined
  }
}

/**
 * Resolve the caller kind. Returns { sessionId, workerOf } where workerOf is the ticket whose
 * worker session this is (any state), or null; and isRouter when the session is the Router.
 */
export async function callerInfo(
  ctx: any,
  config: any,
  exec: any
): Promise<{
  sessionId: string
  workerOf: string | null
  isRouter: boolean
  isLead: boolean
  isPlanner: boolean
  isOrchestrator: boolean
}> {
  const sessionId = callerSessionId(exec)
  if (!sessionId) return { sessionId: '', workerOf: null, isRouter: false, isLead: false, isPlanner: false, isOrchestrator: false }
  let workerOf: string | null = null
  try {
    const data = await readState(ctx, config)
    const hit = (data.tickets || []).find((t: any) => t.sessionId === sessionId)
    if (hit) workerOf = String(hit.id)
  } catch {}
  const routerCfg = ticketPolicy(config).router
  let isRouter = !!routerCfg.sessionId && sessionId === routerCfg.sessionId
  if (!isRouter) {
    try {
      const state = await readRouterState(ctx, config)
      if (state && state.sessionId === sessionId) isRouter = true
    } catch {}
  }
  let isPlanner = false
  try {
    const planners = await readPlanners(ctx, config)
    isPlanner = Object.values(planners).some((p: any) => p && p.sessionId === sessionId)
  } catch {}
  const isLead = !!routerCfg.leadSessionId && routerCfg.leadSessionId === sessionId
  // Orchestrator: an explicit orchestrator session, or the Router session when Router is enabled.
  const orchCfg = typeof config?.ticketOrchestratorSessionId === 'string' ? config.ticketOrchestratorSessionId.trim() : ''
  const isOrchestrator = (!!orchCfg && orchCfg === sessionId) || (routerCfg.enabled && isRouter)
  return { sessionId, workerOf, isRouter, isLead, isPlanner, isOrchestrator }
}

/** Throw forbidden when a worker or Router session tries a human-only ticket action. */
export async function requireHumanAction(ctx: any, config: any, exec: any, action: string): Promise<void> {
  const info = await callerInfo(ctx, config, exec)
  if (!info.sessionId) return // owner / HTTP route
  if (info.workerOf || info.isRouter) {
    throw new PlatformError('forbidden', 'action ' + action + ' is not allowed from a ticket worker/Router session')
  }
  if (info.isPlanner && !['ticket_create', 'ticket_run'].includes(action)) {
    throw new PlatformError(
      'forbidden',
      'action ' + action + ' is not allowed from the planner session (planner may only create/run tickets)'
    )
  }
}

/** Actions an orchestrator agent may perform (Router or explicit orchestrator session). */
export const ORCHESTRATOR_ACTIONS = [
  'ticket_answer',
  'ticket_rework',
  'ticket_refresh',
  'ticket_retry',
  'ticket_run',
  'ticket_create',
  'ticket_poll',
  'flow_start',
  'ticket_message',
  'ticket_router',
  'ticket_epic',
  'ticket_inbox',
  'ticket_health',
  'ticket',
  'tickets',
  'flow'
]

/** Allow human-only actions for humans, lead, planner (restricted) and orchestrator (allowlist). */
export async function requireOrchestratorOrHuman(ctx: any, config: any, exec: any, action: string): Promise<void> {
  const info = await callerInfo(ctx, config, exec)
  if (!info.sessionId) return // owner / HTTP route
  if (info.workerOf) throw new PlatformError('forbidden', 'action ' + action + ' is not allowed from a ticket worker session')
  if (info.isOrchestrator) {
    if (ORCHESTRATOR_ACTIONS.includes(action)) return
    throw new PlatformError('forbidden', 'action ' + action + ' is not allowed from the orchestrator (not in its allowlist)')
  }
  if (info.isRouter)
    throw new PlatformError(
      'forbidden',
      'action ' + action + ' is not allowed from the Router session (enable ticketRouterEnabled as orchestrator or use ticket_answer)'
    )
  if (info.isPlanner && !['ticket_create', 'ticket_run'].includes(action)) {
    throw new PlatformError(
      'forbidden',
      'action ' + action + ' is not allowed from the planner session (planner may only create/run tickets)'
    )
  }
}

/** ticket_help: only the worker of THIS ticket may ask for help on it. */
export async function requireTicketWorker(ctx: any, config: any, exec: any, ticketId: string): Promise<void> {
  const info = await callerInfo(ctx, config, exec)
  if (!info.sessionId) return // owner / HTTP route / direct call
  if (info.workerOf === ticketId) return
  throw new PlatformError('forbidden', 'ticket_help may only be called by the worker session of ticket ' + ticketId)
}

/** ticket_answer: only the Router session or the configured lead session may answer. */
export async function requireAnswerer(ctx: any, config: any, exec: any): Promise<void> {
  const info = await callerInfo(ctx, config, exec)
  if (!info.sessionId) return // owner / HTTP route
  if (info.isRouter || info.isLead) return
  throw new PlatformError('forbidden', 'ticket_answer may only be called by the Router session or the human lead session')
}

/** ticket_cancel: a worker may only cancel its own ticket; other workers are refused. */
export async function requireCancelAllowed(ctx: any, config: any, exec: any, ticketId: string): Promise<void> {
  const info = await callerInfo(ctx, config, exec)
  if (!info.sessionId) return
  if (info.isRouter) throw new PlatformError('forbidden', 'the Router session may only answer tickets; ticket_cancel is not allowed')
  if (info.workerOf === ticketId) return
  if (info.workerOf) throw new PlatformError('forbidden', 'a worker may only cancel its own ticket')
}

export { service as _callerService }

export type CallerRole = 'owner' | 'lead' | 'orchestrator' | 'planner' | 'router' | 'worker' | 'session'

/** Coarse role used by the permission matrix (A worker wins over Router/planner/lead). */
export function roleOf(info: {
  sessionId: string
  workerOf: string | null
  isRouter: boolean
  isLead: boolean
  isPlanner?: boolean
}): CallerRole {
  if (!info.sessionId) return 'owner'
  if (info.workerOf) return 'worker'
  if (info.isRouter) return 'router'
  if (info.isLead) return 'lead'
  if (info.isPlanner) return 'planner'
  return 'session'
}

/** Whether the configured lead session id currently resolves to a live/cold-resolvable agent. */
export async function resolveLeadTarget(
  ctx: any,
  config: any
): Promise<{ configured: boolean; sessionId: string; resolvable: boolean; reason?: string }> {
  const lead = ticketPolicy(config).router.leadSessionId
  if (!lead) return { configured: false, sessionId: '', resolvable: false, reason: 'ticketLeadSessionId is not configured' }
  let controller: any = null
  try {
    controller = typeof ctx?.get === 'function' ? ctx.get('sessionController') : ctx?.sessionController
  } catch {}
  if (!controller || typeof controller.resolveAgent !== 'function') {
    return { configured: true, sessionId: lead, resolvable: false, reason: 'sessionController cannot resolve sessions' }
  }
  try {
    const r = await controller.resolveAgent(lead)
    if (r && r.agent) return { configured: true, sessionId: lead, resolvable: true }
    return { configured: true, sessionId: lead, resolvable: false, reason: 'lead session no longer resolves (archived or deleted)' }
  } catch (error: any) {
    return { configured: true, sessionId: lead, resolvable: false, reason: String(error?.message ?? error).slice(0, 160) }
  }
}
