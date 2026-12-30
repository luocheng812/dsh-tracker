/** Execution placement contract for a ticket: local worktree (default) or a registered anydev execution host. */
export const EXECUTION_BACKENDS = ['local', 'anydev'] as const
export type ExecutionBackendKind = (typeof EXECUTION_BACKENDS)[number]

export interface TicketExecution {
  /** Where the worker's file/shell tools run. Defaults to local when omitted. */
  backend: ExecutionBackendKind
  /** anydev environment id (evnIns-...); only with backend=anydev (or recorded on a local ticket for read-only linkage). */
  envId?: string
  /** DSH execution-host handle, e.g. anydev-klausluo-any58.devcloud.woa.com. */
  execHandle?: string
  /** Absolute working directory on the execution host (for anydev) or local worktree path (managed by tracker). */
  cwd?: string
  /** Optional base branch to start the ticket worktree from; default = the checkout's current branch. */
  baseBranch?: string
  /**
   * anydev only: run the worker without DSH's process sandbox (permission preset danger-full-access).
   * The disposable cloud container is the isolation boundary; workspace-write is unusable on kernels
   * that refuse user namespaces (bwrap fails with Operation not permitted). Default false.
   */
  unsandboxed?: boolean
  /** Read-only snapshot from dsh-anydev's resolve route at create/run time (never authoritative; refreshed on each run). */
  envStatus?: string
  /** anydev auto-sleep deadline (ISO-ish string as reported by anydev), for display/warning only. */
  expectedStopTime?: string
  /** When the read-only resolve snapshot last succeeded. */
  resolvedAt?: string
}

export interface ExecutionInput {
  backend?: unknown
  envId?: unknown
  execHandle?: unknown
  cwd?: unknown
  baseBranch?: unknown
  unsandboxed?: unknown
  envStatus?: unknown
  expectedStopTime?: unknown
  resolvedAt?: unknown
}

/** Normalize untrusted ticket input into a bounded execution object; invalid values are rejected. */
export function normalizeTicketExecution(input: unknown): TicketExecution {
  if (input === undefined || input === null) return { backend: 'local' }
  if (typeof input !== 'object' || Array.isArray(input)) throw Object.assign(new Error('execution must be an object'), { code: 'invalid' })
  const raw = input as ExecutionInput
  const backend = raw.backend === undefined || raw.backend === null || raw.backend === '' ? 'local' : String(raw.backend)
  if (!(EXECUTION_BACKENDS as readonly string[]).includes(backend)) {
    throw Object.assign(new Error('execution.backend must be one of: ' + EXECUTION_BACKENDS.join(', ')), { code: 'invalid' })
  }
  const envId = raw.envId === undefined || raw.envId === null ? undefined : String(raw.envId).trim().slice(0, 200)
  const execHandle = raw.execHandle === undefined || raw.execHandle === null ? undefined : String(raw.execHandle).trim().slice(0, 300)
  const cwd = raw.cwd === undefined || raw.cwd === null ? undefined : String(raw.cwd).trim().slice(0, 1000)
  if (backend === 'anydev') {
    if (!envId && !execHandle) {
      throw Object.assign(new Error('execution.backend=anydev requires envId or execHandle'), { code: 'invalid' })
    }
    if (cwd !== undefined && !cwd.startsWith('/')) {
      throw Object.assign(new Error('execution.cwd must be an absolute path on the execution host'), { code: 'invalid' })
    }
  }
  return {
    backend: backend as ExecutionBackendKind,
    ...(envId ? { envId } : {}),
    ...(execHandle ? { execHandle } : {}),
    ...(cwd ? { cwd } : {}),
    ...(typeof raw.baseBranch === 'string' && raw.baseBranch.trim() ? { baseBranch: raw.baseBranch.trim().slice(0, 200) } : {}),
    ...(raw.unsandboxed === true ? { unsandboxed: true } : {}),
    ...(raw.envStatus ? { envStatus: String(raw.envStatus).slice(0, 40) } : {}),
    ...(raw.expectedStopTime ? { expectedStopTime: String(raw.expectedStopTime).slice(0, 60) } : {}),
    ...(raw.resolvedAt ? { resolvedAt: String(raw.resolvedAt).slice(0, 40) } : {})
  }
}

/** Recorded execution of a ticket: backend plus the actually chosen session/host details. */
export function executionOf(ticket: any): TicketExecution & { sessionId?: string; worktreePath?: string } {
  const raw = ticket && typeof ticket.execution === 'object' && ticket.execution ? ticket.execution : { backend: 'local' }
  return {
    backend: raw.backend === 'anydev' ? 'anydev' : 'local',
    ...(raw.envId ? { envId: String(raw.envId) } : {}),
    ...(raw.execHandle ? { execHandle: String(raw.execHandle) } : {}),
    ...(raw.cwd ? { cwd: String(raw.cwd) } : {}),
    ...(raw.baseBranch ? { baseBranch: String(raw.baseBranch) } : {}),
    ...(raw.unsandboxed === true ? { unsandboxed: true } : {}),
    ...(raw.envStatus ? { envStatus: String(raw.envStatus) } : {}),
    ...(raw.expectedStopTime ? { expectedStopTime: String(raw.expectedStopTime) } : {}),
    ...(raw.resolvedAt ? { resolvedAt: String(raw.resolvedAt) } : {}),
    ...(ticket && ticket.sessionId ? { sessionId: String(ticket.sessionId) } : {}),
    ...(ticket && ticket.worktree && ticket.worktree.path ? { worktreePath: String(ticket.worktree.path) } : {})
  }
}
