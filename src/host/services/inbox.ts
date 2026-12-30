/** Attention inbox: what a human needs to act on right now, plus read/unread cursors. */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { stateDir } from './governance.ts'
import { readState } from './ticket-store.ts'
import { ticketPolicy } from '../domain/ticket-policy.ts'
import { reviewStateOf } from './pr-reflow.ts'

export interface AttentionItem {
  key: string
  kind: 'help' | 'approval' | 'review' | 'merge-ready' | 'stuck' | 'escalated'
  ticketId: string
  title: string
  detail: string
  at: string
}

export interface InboxState {
  read: Record<string, string>
  notified: Record<string, string>
}

export function inboxFile(ctx: any, config: any): string {
  return path.join(stateDir(ctx, config), 'inbox.json')
}

export async function readInboxState(ctx: any, config: any = {}): Promise<InboxState> {
  try {
    const raw = JSON.parse(await fs.readFile(inboxFile(ctx, config), 'utf8'))
    if (raw && typeof raw === 'object')
      return {
        read: raw.read && typeof raw.read === 'object' ? raw.read : {},
        notified: raw.notified && typeof raw.notified === 'object' ? raw.notified : {}
      }
  } catch {}
  return { read: {}, notified: {} }
}

async function writeInboxState(ctx: any, config: any, next: InboxState): Promise<void> {
  const file = inboxFile(ctx, config)
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = file + '.tmp-' + process.pid + '-' + Math.random().toString(16).slice(2)
  await fs.writeFile(tmp, JSON.stringify(next, null, 2), 'utf8')
  await fs.rename(tmp, file)
}

const STUCK_MS = 5 * 60 * 1000

/** Pure aggregation: which tickets currently need a human (help, approval, review, merge-ready, stuck). */
export function computeAttention(tickets: any[], now = Date.now()): AttentionItem[] {
  const items: AttentionItem[] = []
  for (const t of tickets) {
    const at = String(t.updatedAt || t.createdAt || '')
    if (t.state === 'waiting_input' && t.help && t.help.status === 'waiting') {
      items.push({
        key: 'help:' + t.id + ':' + String(t.help.at || ''),
        kind: 'help',
        ticketId: t.id,
        title: t.title,
        detail: String(t.help.question || '').slice(0, 200),
        at
      })
    }
    if (t.rework && t.rework.escalatedAt) {
      items.push({
        key: 'escalated:' + t.id + ':' + String(t.rework.escalatedAt),
        kind: 'escalated',
        ticketId: t.id,
        title: t.title,
        detail: 'auto-rework reached max rounds; needs a human decision',
        at
      })
    }
    if (t.state === 'queued' && t.requiresApproval && t.approved !== true) {
      items.push({
        key: 'approval:' + t.id,
        kind: 'approval',
        ticketId: t.id,
        title: t.title,
        detail: 'mention ticket needs approval before running',
        at
      })
    }
    if (t.state === 'done' && t.prNumber) {
      const rs = reviewStateOf(t)
      if (rs.stage === 'mergeable' || rs.stage === 'review-ready') {
        items.push({
          key: 'merge-ready:' + t.id + ':' + String(t.pr?.headSha || t.pr?.fetchedAt || ''),
          kind: 'merge-ready',
          ticketId: t.id,
          title: t.title,
          detail: 'PR #' + t.prNumber + ' is ready for a human merge decision',
          at
        })
      } else if (!t.pr?.isDraft || rs.reasons.length) {
        items.push({
          key: 'review:' + t.id + ':' + String(t.pr?.headSha || t.pr?.fetchedAt || ''),
          kind: 'review',
          ticketId: t.id,
          title: t.title,
          detail: rs.reasons.join('; ').slice(0, 200) || 'PR needs attention (draft / checks / review)',
          at
        })
      }
    }
    if ((t.state === 'running' || t.state === 'waiting_input') && Date.parse(String(t.updatedAt || '')) < now - STUCK_MS) {
      items.push({
        key: 'stuck:' + t.id + ':' + String(t.state),
        kind: 'stuck',
        ticketId: t.id,
        title: t.title,
        detail: 'no update for over 5 minutes (' + t.state + ')',
        at
      })
    }
  }
  return items
}

export async function buildAttentionInbox(
  ctx: any,
  config: any = {}
): Promise<{ items: AttentionItem[]; unread: number; byKind: Record<string, number>; enabled: boolean }> {
  const policy = ticketPolicy(config)
  const state = await readState(ctx, config)
  const inbox = await readInboxState(ctx, config)
  const items = computeAttention(state.tickets || [])
  const byKind: Record<string, number> = {}
  for (const it of items) byKind[it.kind] = (byKind[it.kind] || 0) + 1
  const unreadItems = items.filter((it) => !inbox.read[it.key])
  return { items, unread: unreadItems.length, byKind, enabled: policy.enabled }
}

/** Mark items read (all or specific keys). Returns the new unread count. */
export async function markInboxRead(ctx: any, config: any = {}, keys?: string[]): Promise<{ read: number; unread: number }> {
  const state = await readState(ctx, config)
  const inbox = await readInboxState(ctx, config)
  const items = computeAttention(state.tickets || [])
  const targets = keys && keys.length ? items.filter((it) => keys.includes(it.key)) : items
  const now = new Date().toISOString()
  for (const it of targets) inbox.read[it.key] = now
  // Keep the read map bounded.
  const entries = Object.entries(inbox.read)
  if (entries.length > 500) inbox.read = Object.fromEntries(entries.sort((a, b) => a[1].localeCompare(b[1])).slice(entries.length - 500))
  await writeInboxState(ctx, config, inbox)
  return { read: targets.length, unread: items.filter((it) => !inbox.read[it.key]).length }
}
