/**
 * Ticket execution placement: local worktree (default) or a registered anydev execution host.
 *
 * This module owns two things:
 *  1. resolveExecution(ctx, ticket): validate the recorded placement against the live DSH services
 *     (execHostOption / execHostPolicy) and return the host handle, remote cwd and a local placeholder
 *     workspace path that a DSH session can be created in.
 *  2. bindSessionToHost(ctx, session, handle, hostCwd): record the session's allowed host and select it,
 *     so the worker's file/shell tools run on the remote host while the model/session/memory stay local.
 *
 * It does not create worktrees: the caller (tickets.ts) runs the remote git operations.
 */
import { promises as fs } from 'node:fs'
import { PlatformError } from '../platforms/errors.ts'
import { executionOf, type TicketExecution } from '../domain/execution.ts'

export interface ResolvedExecution {
  backend: 'local' | 'anydev'
  /** anydev env id when known. */
  envId?: string
  /** DSH exec host handle; only for backend=anydev. */
  execHandle?: string
  /** Absolute working directory on the host (anydev) or local worktree path (local). */
  cwd?: string
  /** Local placeholder directory that represents the remote workspace to the DSH workspace registry. */
  placeholderDir?: string
  /** anydev + explicit unsandboxed: run the worker with danger-full-access (disposable container is the isolation boundary). */
  unsandboxed?: boolean
}

function service(ctx: any, name: string): any {
  return typeof ctx?.get === 'function' ? ctx.get(name) : ctx?.[name]
}

/**
 * Resolve placement for a ticket. For backend=anydev the host must be registered right now (an
 * unregistered / stopped environment fails here, never falls back to local execution).
 */
export async function resolveExecution(ctx: any, ticket: any): Promise<ResolvedExecution> {
  const placement: TicketExecution = executionOf(ticket)
  if (placement.backend !== 'anydev') {
    return { backend: 'local', cwd: ticket?.worktree?.path }
  }
  const execHosts = service(ctx, 'execHosts')
  const handle = placement.execHandle
  if (!handle) {
    throw new PlatformError('conflict', 'ticket ' + ticket.id + ' is placed on anydev but has no execHandle; resolve envId first')
  }
  let hosts: any[] = []
  try {
    hosts = typeof execHosts?.list === 'function' ? execHosts.list() : []
  } catch {
    hosts = []
  }
  const registered = hosts.some((h: any) => String(h?.handle ?? h) === handle)
  if (!registered) {
    throw new PlatformError(
      'unavailable',
      'execution host ' +
        handle +
        ' is not registered; start the anydev environment or clear the ticket placement (never falling back to local)'
    )
  }
  const execHostOption = service(ctx, 'execHostOption')
  if (!execHostOption || typeof execHostOption.createWorkspace !== 'function') {
    throw new PlatformError('unavailable', 'DSH execHostOption is unavailable; cannot place a worker on an anydev host')
  }
  let hostCwd = placement.cwd || '/root'
  if (placement.cwd) hostCwd = placement.cwd
  let placeholderDir: string | undefined
  try {
    const ws = await execHostOption.createWorkspace(handle, hostCwd, new AbortController().signal)
    placeholderDir = typeof ws === 'string' ? ws : (ws?.path ?? ws?.directory ?? undefined)
    if (!placeholderDir) throw new PlatformError('unavailable', 'execHostOption.createWorkspace returned no local workspace path')
  } catch (error: any) {
    if (error instanceof PlatformError) throw error
    throw new PlatformError(
      'unavailable',
      'could not prepare workspace on ' + handle + ': ' + String(error?.message ?? error).slice(0, 300)
    )
  }
  return {
    backend: 'anydev',
    envId: placement.envId,
    execHandle: handle,
    cwd: hostCwd,
    placeholderDir,
    ...(placement.unsandboxed === true ? { unsandboxed: true } : {})
  }
}

/**
 * Bind a freshly created worker session to the resolved execution host. The session must already
 * exist (created in the placeholder workspace / remote cwd). For local, this is a no-op.
 */
export async function bindSessionToHost(ctx: any, agentOrSession: any, resolved: ResolvedExecution): Promise<void> {
  if (resolved.backend !== 'anydev') return
  const policy = service(ctx, 'execHostPolicy')
  if (!policy || typeof policy.setAllowedHosts !== 'function') {
    throw new PlatformError('unavailable', 'DSH execHostPolicy is unavailable; cannot bind worker to ' + resolved.execHandle)
  }
  const handle = resolved.execHandle as string
  const cwd = resolved.cwd || '/root'
  // Accept either the Agent handle (setCurrentHost needs it) or a bare Session.
  const agent = agentOrSession?.session ? agentOrSession : undefined
  const session = agent ? agent.session : agentOrSession
  if (!session) throw new PlatformError('invalid', 'bindSessionToHost needs an Agent or a Session')
  const hosts = [{ kind: 'exec-host' as const, id: handle, cwd }]
  policy.setAllowedHosts(session, hosts)
  if (agent && typeof policy.setCurrentHost === 'function') {
    await policy.setCurrentHost(agent, { kind: 'exec-host', id: handle, cwd })
  }
}

export { fs as _fs }
