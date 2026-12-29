/** Running-worker steering: deliver a text message to a live ticket worker session via DSH's native steer. */
import { randomUUID } from 'node:crypto'
import { PlatformError } from '../platforms/errors.ts'
import { getTicket, patchTicket, addHistory } from './ticket-store.ts'

/** Maximum length of one steering message; the history note is bounded separately by addHistory. */
export const MAX_MESSAGE_LENGTH = 8000
/** Message ids returned by the last N steers are deduplicated for retries (same requestId). */
export interface TicketMessageResult {
  accepted: boolean
  ticketId: string
  sessionId: string
  messageId: string
  requestId: string
  stateAfter: string
}

export interface SendTicketMessageDeps {
  /** Injectable controller for tests; defaults to ctx.sessionController. */
  sessionController?: any
}

function controllerOf(ctx: any, deps: SendTicketMessageDeps = {}): any {
  const controller = deps.sessionController ?? (typeof ctx?.get === 'function' ? ctx.get('sessionController') : ctx?.sessionController)
  if (!controller || typeof controller.prompt !== 'function') {
    throw new PlatformError('unavailable', 'DSH sessionController is unavailable in this composition; cannot steer a worker')
  }
  return controller
}

/**
 * Send a text steer to one running ticket's worker session.
 * - Only a running ticket with a recorded sessionId may be steered.
 * - The target must resolve to a live agent; archived / unknown / subagent-owned sessions are refused by the controller.
 * - Text only; no reply is awaited; the returned messageId confirms inbox acceptance, not that the worker read it.
 */
export async function sendTicketMessage(
  ctx: any,
  config: any,
  ticketId: string,
  message: string,
  options: { requestId?: string; clientTimeZone?: string } = {},
  deps: SendTicketMessageDeps = {}
): Promise<TicketMessageResult> {
  const id = String(ticketId ?? '').trim()
  if (!id) throw new PlatformError('invalid', 'ticketId is required')
  const text = String(message ?? '')
  if (!text.trim()) throw new PlatformError('invalid', 'message must be non-empty text')
  if (text.length > MAX_MESSAGE_LENGTH) throw new PlatformError('invalid', 'message is too long (max ' + MAX_MESSAGE_LENGTH + ' chars)')
  const ticket = await getTicket(ctx, config, id)
  if (ticket.state !== 'running') {
    throw new PlatformError('conflict', 'ticket ' + id + ' is ' + ticket.state + ', not running; only a running worker can be steered')
  }
  const sessionId = String(ticket.sessionId ?? '').trim()
  if (!sessionId) throw new PlatformError('conflict', 'ticket ' + id + ' has no worker session yet')
  const controller = controllerOf(ctx, deps)
  const requestId = String(options.requestId ?? '').trim() || 'ticket-msg-' + randomUUID()
  // Duplicate requestId (retry after a lost reply) replays the prior accepted result instead of sending twice.
  const prior = Array.isArray(ticket.messages) ? ticket.messages.find((m: any) => m && m.requestId === requestId) : null
  if (prior && prior.accepted === true && prior.messageId) {
    return {
      accepted: true,
      ticketId: id,
      sessionId,
      messageId: prior.messageId,
      requestId,
      stateAfter: ticket.state
    }
  }
  let resolved: any = null
  try {
    if (typeof controller.resolveAgent === 'function') resolved = await controller.resolveAgent(sessionId)
  } catch (error: any) {
    throw new PlatformError(
      'unavailable',
      'could not resolve worker session ' + sessionId + ': ' + String(error?.message ?? error).slice(0, 300)
    )
  }
  if (!resolved || !resolved.agent) {
    throw new PlatformError('not_found', 'worker session ' + sessionId + ' is not live; cannot steer it')
  }
  const acceptedAt = new Date().toISOString()
  const prompt = typeof controller.prompt === 'function' ? controller.prompt.bind(controller) : null
  if (!prompt) throw new PlatformError('unavailable', 'DSH sessionController cannot prompt a worker')
  try {
    await prompt(
      {
        requestId,
        sessionId,
        mode: 'steer',
        content: [{ type: 'text', text }],
        ...(options.clientTimeZone ? { clientTimeZone: options.clientTimeZone } : {})
      },
      new AbortController().signal
    )
  } catch (error: any) {
    throw new PlatformError(
      'unavailable',
      'could not steer worker session ' + sessionId + ': ' + String(error?.message ?? error).slice(0, 300)
    )
  }
  const entry = {
    at: acceptedAt,
    requestId,
    messageId: requestId,
    text: text.slice(0, 500),
    accepted: true
  }
  // Persist the accepted steer as an append-only ticket ledger entry; cap retained entries.
  const existing = Array.isArray(ticket.messages) ? ticket.messages.slice(-19) : []
  const updated = await patchTicket(ctx, config, id, {
    messages: [...existing, entry],
    history: addHistory(ticket, ticket.state, 'steer accepted: ' + text.slice(0, 200))
  })
  return {
    accepted: true,
    ticketId: id,
    sessionId,
    messageId: requestId,
    requestId,
    stateAfter: updated.state
  }
}
