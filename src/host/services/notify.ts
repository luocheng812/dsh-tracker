/** Notification adapter: deliver human-attention events to the configured lead session (best-effort, deduped). */
import { ticketPolicy } from '../domain/ticket-policy.ts'
import { readInboxState, inboxFile } from './inbox.ts'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { patchTicket } from './ticket-store.ts'

export interface NotifyInput {
  kind: string
  ticketId?: string
  title?: string
  text: string
  signature?: string
}

export interface NotifyResult {
  sent: boolean
  deduped?: boolean
  reason?: string
}

async function writeInbox(ctx: any, config: any, state: any): Promise<void> {
  const file = inboxFile(ctx, config)
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = file + '.tmp-' + process.pid + '-' + Math.random().toString(16).slice(2)
  await fs.writeFile(tmp, JSON.stringify(state, null, 2), 'utf8')
  await fs.rename(tmp, file)
}

function controllerOf(ctx: any): any {
  try {
    return typeof ctx?.get === 'function' ? ctx.get('sessionController') : ctx?.sessionController
  } catch {}
  return null
}

/**
 * Send one human-attention notification to the lead session when configured and resolvable.
 * Deduped by kind:ticketId:signature. Never throws into the caller; failures are recorded on the
 * ticket (if any) and returned in the result.
 */
export async function notifyHuman(ctx: any, config: any = {}, input: NotifyInput): Promise<NotifyResult> {
  const policy = ticketPolicy(config)
  const lead = policy.router.leadSessionId
  const key = input.kind + ':' + (input.ticketId || '') + ':' + (input.signature || input.text.slice(0, 80))
  const inbox = await readInboxState(ctx, config)
  if (inbox.notified[key]) return { sent: false, deduped: true }
  const record = async (reason: string, sent: boolean): Promise<NotifyResult> => {
    inbox.notified[key] = new Date().toISOString()
    const entries = Object.entries(inbox.notified)
    if (entries.length > 1000)
      inbox.notified = Object.fromEntries(entries.sort((a, b) => a[1].localeCompare(b[1])).slice(entries.length - 1000))
    await writeInbox(ctx, config, inbox).catch(() => {})
    if (input.ticketId) {
      await patchTicket(ctx, config, input.ticketId, {
        lastNotify: { at: new Date().toISOString(), kind: input.kind, sent, ...(sent ? {} : { reason }) }
      }).catch(() => {})
    }
    return sent ? { sent: true } : { sent: false, reason }
  }
  if (!lead) return record('ticketLeadSessionId is not configured', false)
  const controller = controllerOf(ctx)
  if (!controller || typeof controller.prompt !== 'function') return record('sessionController is unavailable', false)
  let resolvable = false
  try {
    if (typeof controller.resolveAgent === 'function') {
      const r = await controller.resolveAgent(lead)
      resolvable = !!(r && r.agent)
    } else resolvable = true
  } catch {}
  if (!resolvable) return record('lead session ' + lead + ' no longer resolves (archived or deleted)', false)
  try {
    await controller.prompt(
      {
        requestId: 'notify-' + key.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 80) + '-' + Date.now(),
        sessionId: lead,
        mode: 'queue',
        content: [
          {
            type: 'text',
            text:
              '[TRACKER ' +
              input.kind.toUpperCase() +
              ']' +
              (input.ticketId ? ' ticket=' + input.ticketId : '') +
              '\n' +
              input.text.slice(0, 3000)
          }
        ]
      },
      new AbortController().signal
    )
    return record('', true)
  } catch (error: any) {
    return record(String(error?.message ?? error).slice(0, 200), false)
  }
}
