/** Remote execution backend: mock exec-host services and verify placement/binding/failure semantics. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveExecution, bindSessionToHost } from '../../src/host/services/execution-context.ts'
import { normalizeTicketExecution, executionOf } from '../../src/host/domain/execution.ts'

function mockCtx(overrides: any = {}) {
  const state: any = {
    hosts: [{ handle: 'anydev-any58.devcloud.woa.com', displayName: 'any58' }],
    creates: [] as any[],
    allowed: [] as any[],
    current: [] as any[],
    ...overrides
  }
  const ctx = {
    get(name: string) {
      if (name === 'execHosts') return { list: () => state.hosts, handle: (h: string) => h }
      if (name === 'execHostOption')
        return {
          createWorkspace: async (handle: string, cwd: string) => {
            state.creates.push({ handle, cwd })
            if (state.createError) throw state.createError
            return { path: '/host-home/data/client-ui-exec-host/workspaces/abc/' + cwd.split('/').pop() }
          }
        }
      if (name === 'execHostPolicy')
        return {
          setAllowedHosts: (session: any, hosts: any[]) => {
            state.allowed.push({ session, hosts })
          },
          setCurrentHost: async (agent: any, host: any) => {
            state.current.push({ agent, host })
          }
        }
      return undefined
    }
  }
  return { ctx, state }
}

test('normalizeTicketExecution defaults to local and validates anydev', () => {
  assert.deepEqual(normalizeTicketExecution(undefined), { backend: 'local' })
  assert.deepEqual(normalizeTicketExecution({ backend: 'local' }), { backend: 'local' })
  const any = normalizeTicketExecution({ backend: 'anydev', envId: 'e1', cwd: '/root/repo' })
  assert.deepEqual(any, { backend: 'anydev', envId: 'e1', cwd: '/root/repo' })
  assert.throws(() => normalizeTicketExecution({ backend: 'anydev' }), /envId or execHandle/)
  assert.throws(() => normalizeTicketExecution({ backend: 'anydev', envId: 'e1', cwd: 'relative/path' }), /absolute path/)
  assert.throws(() => normalizeTicketExecution({ backend: 'docker' }), /backend must be one of/)
  assert.throws(() => normalizeTicketExecution('local'), /must be an object/)
})

test('resolveExecution local needs no host services', async () => {
  const { ctx } = mockCtx()
  const res = await resolveExecution(ctx, { id: 't1', execution: { backend: 'local' }, worktree: { path: '/tmp/wt' } })
  assert.equal(res.backend, 'local')
  assert.equal(res.cwd, '/tmp/wt')
})

test('resolveExecution anydev creates a placeholder workspace and requires a registered handle', async () => {
  const { ctx, state } = mockCtx()
  const res = await resolveExecution(ctx, {
    id: 't1',
    execution: { backend: 'anydev', envId: 'e1', execHandle: 'anydev-any58.devcloud.woa.com', cwd: '/data/repo' }
  })
  assert.equal(res.backend, 'anydev')
  assert.equal(res.execHandle, 'anydev-any58.devcloud.woa.com')
  assert.equal(res.placeholderDir, '/host-home/data/client-ui-exec-host/workspaces/abc/repo')
  assert.deepEqual(state.creates, [{ handle: 'anydev-any58.devcloud.woa.com', cwd: '/data/repo' }])
})

test('resolveExecution refuses unregistered host and never falls back to local', async () => {
  const { ctx } = mockCtx({ hosts: [] })
  await assert.rejects(
    () => resolveExecution(ctx, { id: 't1', execution: { backend: 'anydev', envId: 'e1', execHandle: 'anydev-missing' } }),
    /not registered/
  )
})

test('resolveExecution refuses anydev without an execHandle', async () => {
  const { ctx } = mockCtx()
  await assert.rejects(() => resolveExecution(ctx, { id: 't1', execution: { backend: 'anydev', envId: 'e1' } }), /has no execHandle/)
})

test('bindSessionToHost records allowed host and selects it; local is a no-op', async () => {
  const { ctx, state } = mockCtx()
  const session = { id: 's1' }
  // Agent handle form: setCurrentHost is called with the agent.
  const agent = { session }
  await bindSessionToHost(ctx, agent, { backend: 'anydev', execHandle: 'anydev-any58.devcloud.woa.com', cwd: '/data/repo' })
  assert.equal(state.allowed.length, 1)
  assert.deepEqual(state.allowed[0].hosts, [{ kind: 'exec-host', id: 'anydev-any58.devcloud.woa.com', cwd: '/data/repo' }])
  assert.equal(state.current.length, 1)
  assert.equal(state.current[0].agent, agent)
  await bindSessionToHost(ctx, agent, { backend: 'local' })
  assert.equal(state.allowed.length, 1)
})

test('bindSessionToHost rejects a bare Session and records nothing', async () => {
  const { ctx, state } = mockCtx()
  await assert.rejects(
    () => bindSessionToHost(ctx, { id: 's1' }, { backend: 'anydev', execHandle: 'h1', cwd: '/x' }),
    /needs an Agent handle/
  )
  assert.equal(state.allowed.length, 0)
  assert.equal(state.current.length, 0)
})

test('bindSessionToHost fails clearly when execHostPolicy is missing', async () => {
  const { ctx } = mockCtx()
  const badCtx = { get: (name: string) => (name === 'execHostPolicy' ? undefined : ctx.get(name)) }
  await assert.rejects(
    () => bindSessionToHost(badCtx, { id: 's1' }, { backend: 'anydev', execHandle: 'anydev-any58.devcloud.woa.com' }),
    /execHostPolicy is unavailable/
  )
})

test('executionOf reads placement and recorded session/worktree', () => {
  const t = { execution: { backend: 'anydev', envId: 'e1' }, sessionId: 's1', worktree: { path: '/wt' } }
  const out = executionOf(t)
  assert.equal(out.backend, 'anydev')
  assert.equal(out.sessionId, 's1')
  assert.equal(out.worktreePath, '/wt')
  assert.equal(executionOf({}).backend, 'local')
})

test('normalizeTicketExecution accepts unsandboxed only as boolean true and keeps it on anydev', () => {
  const exec = normalizeTicketExecution({ backend: 'anydev', envId: 'e1', unsandboxed: true })
  assert.equal(exec.unsandboxed, true)
  assert.equal(normalizeTicketExecution({ backend: 'anydev', envId: 'e1', unsandboxed: 'yes' }).unsandboxed, undefined)
  assert.equal(normalizeTicketExecution({ backend: 'anydev', envId: 'e1' }).unsandboxed, undefined)
  assert.equal(executionOf({ execution: { backend: 'anydev', envId: 'e1', unsandboxed: true } }).unsandboxed, true)
})

test('resolveExecution passes unsandboxed through to the resolved placement', async () => {
  const { ctx } = mockCtx()
  const res = await resolveExecution(ctx, {
    id: 't1',
    execution: { backend: 'anydev', envId: 'e1', execHandle: 'anydev-any58.devcloud.woa.com', cwd: '/data/repo', unsandboxed: true }
  })
  assert.equal(res.unsandboxed, true)
})

test('normalizeTicketExecution keeps an optional baseBranch and executionOf preserves it', () => {
  const e = normalizeTicketExecution({ backend: 'anydev', envId: 'e1', cwd: '/root/repo', baseBranch: 'release/1.0' })
  assert.equal(e.baseBranch, 'release/1.0')
  const out = executionOf({ execution: e })
  assert.equal(out.baseBranch, 'release/1.0')
  assert.equal(normalizeTicketExecution({ backend: 'local' }).baseBranch, undefined)
})
