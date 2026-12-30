/** S1: instance/worker lease + events + resume recovery. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-lease-'))
process.env.TRACKER_STATE_DIR = dir
const leaseSvc = await import('../../src/host/services/state-lease.ts')
const store = await import('../../src/host/services/ticket-store.ts')
const { createTicket, patchTicket, appendEvent, MAX_TICKET_EVENTS, getTicket } = store
const { recoverTickets } = await import('../../src/host/services/tickets.ts')

const ctx: any = { get: () => null, __stateDir: dir }
const config = { ticketsEnabled: true, ticketAutoRun: true, writeEnabled: true, allowRepos: ['*'] }

test('leaseIsStale: missing/old heartbeat is stale, fresh is not', () => {
  const now = Date.now()
  assert.equal(leaseSvc.leaseIsStale(null, now), true)
  assert.equal(leaseSvc.leaseIsStale({ heartbeatAt: new Date(now - 1000).toISOString() }, now, 30_000), false)
  assert.equal(leaseSvc.leaseIsStale({ heartbeatAt: new Date(now - 60_000).toISOString() }, now, 30_000), true)
  assert.equal(leaseSvc.leaseIsStale({ heartbeatAt: 'not-a-date' }, now, 30_000), true)
})

test('acquireInstanceLease is exclusive across "instances" and stale leases can be taken over', async () => {
  const now = new Date()
  const first = await leaseSvc.acquireInstanceLease(ctx, config, now)
  assert.equal(first.acquired, true)
  // Simulate another live instance holding the lease.
  const file = leaseSvc.instanceLeaseFile(ctx, config)
  fs.writeFileSync(
    file,
    JSON.stringify({ instanceId: 'other-host', pid: 999999, startedAt: now.toISOString(), heartbeatAt: now.toISOString() })
  )
  const blocked = await leaseSvc.acquireInstanceLease(ctx, config, now)
  assert.equal(blocked.acquired, false)
  assert.match(blocked.reason!, /another live DSH instance/)
  assert.equal(await leaseSvc.instanceLeaseHeldByOther(ctx, config, now.getTime()), true)
  // A stale lease (heartbeat older than TTL) may be taken over.
  fs.writeFileSync(
    file,
    JSON.stringify({
      instanceId: 'other-host',
      pid: 999999,
      startedAt: now.toISOString(),
      heartbeatAt: new Date(now.getTime() - 120_000).toISOString()
    })
  )
  const taken = await leaseSvc.acquireInstanceLease(ctx, config, now)
  assert.equal(taken.acquired, true)
  assert.equal(taken.owner!.instanceId, leaseSvc.instanceId())
  await leaseSvc.releaseInstanceLease(ctx, config)
  assert.equal(await leaseSvc.readInstanceLease(ctx, config), null)
})

test('appendEvent keeps the semantic stream bounded and records type/actor/data', () => {
  let ticket: any = { events: [] }
  for (let i = 0; i < MAX_TICKET_EVENTS + 5; i++) ticket = { events: appendEvent(ticket, 'evt', { i }, 'tester') }
  assert.equal(ticket.events.length, MAX_TICKET_EVENTS)
  assert.equal(ticket.events[ticket.events.length - 1].data.i, MAX_TICKET_EVENTS + 4)
  assert.equal(ticket.events[0].actor, 'tester')
})

test('recoverTickets: default marks interrupted tickets failed with cleared lease; resume=true re-queues when autoRun on', async () => {
  const state = dir + '-recover'
  fs.rmSync(state, { recursive: true, force: true })
  const sctx: any = { get: () => null, __stateDir: state }
  const cfg = { ticketsEnabled: true, ticketAutoRun: true, writeEnabled: true, allowRepos: ['*'] }
  const a = await createTicket(sctx, cfg, { platform: 'github', project: 'alice/demo', title: 'A', body: 'x' })
  const b = await createTicket(sctx, cfg, { platform: 'github', project: 'alice/demo', title: 'B', body: 'x' })
  await patchTicket(sctx, cfg, a.ticket.id, {
    state: 'running',
    lease: { instanceId: 'old', pid: 1, startedAt: new Date(0).toISOString(), heartbeatAt: new Date(0).toISOString() }
  })
  await patchTicket(sctx, cfg, b.ticket.id, {
    state: 'waiting_input',
    help: { question: 'q', status: 'waiting', at: new Date().toISOString() }
  })
  const res = await recoverTickets(sctx, cfg)
  assert.deepEqual(res.recovered.sort(), [a.ticket.id, b.ticket.id].sort())
  assert.equal((await getTicket(sctx, cfg, a.ticket.id)).state, 'failed')
  assert.equal((await getTicket(sctx, cfg, a.ticket.id)).lease, null)
  // resume mode: recreate and re-queue
  const c = await createTicket(sctx, cfg, { platform: 'github', project: 'alice/demo', title: 'C', body: 'x' })
  await patchTicket(sctx, cfg, c.ticket.id, {
    state: 'running',
    lease: { instanceId: 'old', pid: 1, startedAt: new Date(0).toISOString(), heartbeatAt: new Date(0).toISOString() }
  })
  const res2 = await recoverTickets(sctx, cfg, { resume: true })
  assert.ok(res2.resumed!.includes(c.ticket.id))
  assert.equal((await getTicket(sctx, cfg, c.ticket.id)).state, 'queued')
})
