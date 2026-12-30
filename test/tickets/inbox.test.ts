/** S3: attention inbox aggregation, read state, notification dedup + lead fallback. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-inbox-'))
process.env.TRACKER_STATE_DIR = dir
const inboxSvc = await import('../../src/host/services/inbox.ts')
const { createTicket, patchTicket } = await import('../../src/host/services/ticket-store.ts')
const { notifyHuman } = await import('../../src/host/services/notify.ts')

const baseConfig = { ticketsEnabled: true, writeEnabled: true, allowRepos: ['*'] }

test('computeAttention: help / approval / review / merge-ready / stuck are derived from ticket state', () => {
  const now = Date.now()
  const old = new Date(now - 10 * 60 * 1000).toISOString()
  const tickets = [
    { id: 't1', title: 'help', state: 'waiting_input', help: { status: 'waiting', question: 'Q?', at: old }, updatedAt: old },
    { id: 't2', title: 'approval', state: 'queued', requiresApproval: true, approved: false, updatedAt: old },
    {
      id: 't3',
      title: 'merge ready',
      state: 'done',
      prNumber: 9,
      pr: {
        number: 9,
        state: 'open',
        isDraft: false,
        headSha: 'aaa',
        mergeable: true,
        reviewDecision: 'APPROVED',
        checks: { state: 'success' },
        fetchedAt: old
      },
      updatedAt: old
    },
    {
      id: 't4',
      title: 'draft pr',
      state: 'done',
      prNumber: 10,
      pr: { number: 10, state: 'open', isDraft: true, headSha: 'bbb', mergeable: null, reviewDecision: null, fetchedAt: old },
      updatedAt: old
    },
    { id: 't5', title: 'stuck', state: 'running', updatedAt: old }
  ]
  const items = inboxSvc.computeAttention(tickets, now)
  const kinds = items.map((i: any) => i.kind)
  assert.ok(kinds.includes('help'))
  assert.ok(kinds.includes('approval'))
  assert.ok(kinds.includes('merge-ready'))
  assert.ok(kinds.includes('review'))
  assert.ok(kinds.includes('stuck'))
  const help = items.find((i: any) => i.kind === 'help')!
  assert.match(help.detail, /Q\?/)
})

test('buildAttentionInbox + markInboxRead: unread decreases after marking', async () => {
  const state = dir + '-inbox'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  const { ticket } = await createTicket(sctx, baseConfig, { platform: 'github', project: 'alice/demo', title: 'H', body: 'x' })
  await patchTicket(sctx, baseConfig, ticket.id, {
    state: 'waiting_input',
    help: { status: 'waiting', question: 'Q?', at: new Date().toISOString() }
  })
  const before = await inboxSvc.buildAttentionInbox(sctx, baseConfig)
  assert.equal(before.unread, 1)
  assert.equal(before.byKind.help, 1)
  const res = await inboxSvc.markInboxRead(sctx, baseConfig)
  assert.equal(res.read, 1)
  assert.equal(res.unread, 0)
  const after = await inboxSvc.buildAttentionInbox(sctx, baseConfig)
  assert.equal(after.unread, 0)
})

test('notifyHuman: sends to a resolvable lead, dedupes, and records failure when lead is unresolvable', async () => {
  const state = dir + '-notify'
  fs.rmSync(state, { recursive: true, force: true })
  const prompts: any[] = []
  const controller = {
    async resolveAgent(id: string) {
      if (id === 'session-lead') return { agent: { id } }
      throw new Error('not found')
    },
    async prompt(req: any) {
      prompts.push(req)
      return { accepted: true }
    }
  }
  const nctx: any = { __stateDir: state, get: (name: string) => (name === 'sessionController' ? controller : null) }
  const config = { ...baseConfig, ticketLeadSessionId: 'session-lead' }
  const r1 = await notifyHuman(nctx, config, { kind: 'help', ticketId: 'tkt-1', text: 'need answer', signature: 's1' })
  assert.equal(r1.sent, true)
  assert.equal(prompts.length, 1)
  assert.equal(prompts[0].sessionId, 'session-lead')
  assert.match(prompts[0].content[0].text, /\[TRACKER HELP\]/)
  const r2 = await notifyHuman(nctx, config, { kind: 'help', ticketId: 'tkt-1', text: 'need answer', signature: 's1' })
  assert.equal(r2.deduped, true)
  assert.equal(prompts.length, 1)
  const bad = await notifyHuman(
    nctx,
    { ...baseConfig, ticketLeadSessionId: 'session-gone' },
    { kind: 'help', ticketId: 'tkt-2', text: 'x', signature: 's2' }
  )
  assert.equal(bad.sent, false)
  assert.match(bad.reason!, /no longer resolves/)
  const none = await notifyHuman(nctx, baseConfig, { kind: 'help', ticketId: 'tkt-3', text: 'x', signature: 's3' })
  assert.equal(none.sent, false)
  assert.match(none.reason!, /not configured/)
})
