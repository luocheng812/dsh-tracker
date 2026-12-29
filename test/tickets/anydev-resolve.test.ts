/** createTicket x anydev resolve: auto-fill execHandle, record snapshot fields, warn without blocking. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-anydev-resolve-'))
process.env.TRACKER_STATE_DIR = dir
const { createTicket } = await import('../../src/host/services/tickets.ts')

function ctxWithResolve(value: any) {
  let calls = 0
  return {
    __stateDir: dir,
    get(name: string) {
      if (name !== 'connection') return null
      return {
        browserPeer: { kind: 'owner' },
        createSharedFetchHandler: () => ({
          fetch: async () => {
            calls++
            return new Response(JSON.stringify({ ok: true, value }), { status: 200 })
          }
        })
      }
    },
    get calls() {
      return calls
    }
  }
}

test('createTicket anydev: resolve auto-fills execHandle and records envStatus/expectedStopTime', async () => {
  const ctx = ctxWithResolve({
    found: true,
    auth: 'authenticated',
    envId: 'evnIns-e1',
    name: 'any58',
    status: 'running',
    execHandle: 'anydev-klausluo-any58.devcloud.woa.com',
    execHost: true,
    expectedStopTime: '2030-01-01 08:00:00'
  })
  const config = { ticketsEnabled: true }
  const { ticket } = await createTicket(ctx, config, {
    platform: 'github',
    project: 'alice/demo',
    title: 't',
    execution: { backend: 'anydev', envId: 'evnIns-e1', cwd: '/root/repo' }
  })
  assert.equal(ticket.execution.backend, 'anydev')
  assert.equal(ticket.execution.envId, 'evnIns-e1')
  assert.equal(ticket.execution.execHandle, 'anydev-klausluo-any58.devcloud.woa.com')
  assert.equal(ticket.execution.envStatus, 'running')
  assert.equal(ticket.execution.expectedStopTime, '2030-01-01 08:00:00')
  assert.ok(ticket.execution.resolvedAt)
  assert.equal(ticket.executionWarning, undefined)
})

test('createTicket anydev: non-running env is a warning, not a hard failure', async () => {
  const ctx = ctxWithResolve({
    found: true,
    auth: 'authenticated',
    envId: 'evnIns-e2',
    status: 'stopped',
    execHandle: 'anydev-e2',
    execHost: false,
    execHostError: 'not running'
  })
  const config = { ticketsEnabled: true }
  const { ticket } = await createTicket(ctx, config, {
    platform: 'github',
    project: 'alice/demo',
    title: 't2',
    execution: { backend: 'anydev', envId: 'evnIns-e2' }
  })
  assert.match(String(ticket.executionWarning), /stopped/)
  assert.equal(ticket.execution.execHandle, 'anydev-e2')
  assert.ok(ticket.history.some((h: any) => String(h.note).startsWith('warning:')))
})

test('createTicket anydev: resolve unavailable degrades to a warning with the original placement', async () => {
  const ctx = { __stateDir: dir, get: () => null }
  const config = { ticketsEnabled: true }
  const { ticket } = await createTicket(ctx, config, {
    platform: 'github',
    project: 'alice/demo',
    title: 't3',
    execution: { backend: 'anydev', envId: 'evnIns-e3', cwd: '/root/repo', unsandboxed: true }
  })
  assert.equal(ticket.execution.backend, 'anydev')
  assert.equal(ticket.execution.unsandboxed, true)
  assert.match(String(ticket.executionWarning), /anydev resolve/)
})

test('createTicket local: never calls resolve and keeps execution as local', async () => {
  const ctx = ctxWithResolve({ found: true })
  const config = { ticketsEnabled: true }
  const { ticket } = await createTicket(ctx, config, { platform: 'github', project: 'alice/demo', title: 't4' })
  assert.deepEqual(ticket.execution, { backend: 'local' })
  assert.equal(ticket.executionWarning, undefined)
})
