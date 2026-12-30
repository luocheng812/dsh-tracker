/** Shared write governance for the HTTP routes and the tracker agent tool. */
import { AsyncLocalStorage } from 'node:async_hooks'
import { appendAudit, createIdempotency, type AuditEvent } from './governance.ts'
import { PlatformError } from '../platforms/errors.ts'
import type { Policy } from '../../shared/contracts.ts'

/** Attribution for writes dispatched by the agent tool (HTTP route writes leave it empty). */
const actorStore = new AsyncLocalStorage<{ agent?: string; callId?: string }>()

/** Run fn with the given {agent, callId} attribution attached to audit records. */
export function runAsAgent<T>(actor: { agent?: string; callId?: string }, fn: () => T): T {
  return actorStore.run(actor, fn)
}

/** Non-throwing policy question used where a write step is simply skipped (autoPr / result comment). */
export function writeAllowed(policy: Policy, project: string): boolean {
  if (policy.writeEnabled !== true) return false
  const repos = policy.allowRepos ?? []
  return repos.includes('*') || repos.includes(project)
}

/** Pure write-gate check shared by every write path. Throws a PlatformError on refusal. */
export function assertWritePolicy(policy: Policy, platform: string, project: string): void {
  if (!policy.writeEnabled)
    throw new PlatformError('forbidden', 'writes are disabled: set writeEnabled=true in the plugin config', { platform })
  const repos = policy.allowRepos ?? []
  if (!repos.includes('*') && !repos.includes(project)) {
    throw new PlatformError(
      'forbidden',
      repos.length === 0
        ? `no writable repositories configured: add this project to allowRepos (or a wildcard entry to allow all)`
        : `project ${project} is not in allowRepos`,
      { platform }
    )
  }
}

export type WriteGateway = ReturnType<typeof createWriteGateway>

export interface WriteOp<T = unknown> {
  action: string
  platform: string
  project: string
  number?: string | number | null
  body?: any
  plan?: unknown
  run: () => Promise<T>
}

/** Build the write gateway bound to one plugin context/config. */
export function createWriteGateway({ ctx, config = {}, policy }: { ctx: any; config?: any; policy: Policy }) {
  const activePolicy = policy
  const actorFields = () => {
    const actor = actorStore.getStore()
    if (!actor) return {}
    return {
      via: 'agent',
      ...(actor.agent ? { agent: String(actor.agent) } : {}),
      ...(actor.callId ? { callId: String(actor.callId) } : {})
    }
  }
  const idempotency = createIdempotency(ctx, config)
  const audit = (event: AuditEvent) => appendAudit(ctx, config, event).catch(() => {})
  /** Per-request or configured dry-run: validates and returns the plan without any upstream write. */
  function isDryRun(body: any): boolean {
    return activePolicy.dryRun || body?.dryRun === true
  }
  function dryRunValue(plan: unknown) {
    return { dryRun: true, executed: false, plan }
  }

  async function performWrite<T = unknown>(op: WriteOp<T>): Promise<any> {
    const started = Date.now()
    const rawKey = typeof op.body?.idempotencyKey === 'string' ? op.body.idempotencyKey.trim() : ''
    const key = rawKey
      ? [String(op.action ?? ''), String(op.platform ?? ''), String(op.project ?? ''), String(op.number ?? ''), rawKey].join('|')
      : ''
    if (isDryRun(op.body)) {
      await audit({
        action: op.action,
        ...actorFields(),
        platform: op.platform,
        project: op.project,
        number: op.number ?? null,
        outcome: 'dry_run',
        summary: 'dry-run: no upstream write',
        ms: Date.now() - started
      })
      return dryRunValue(op.plan ?? null)
    }
    try {
      const result = await idempotency.run(key, op.run)
      await audit({
        action: op.action,
        ...actorFields(),
        platform: op.platform,
        project: op.project,
        number: op.number ?? null,
        outcome: 'ok',
        ...(result.replayed ? { summary: 'replayed from idempotency cache' } : {}),
        ms: Date.now() - started,
        idempotencyKey: key || undefined
      })
      if (result.replayed) return { ...(result.value as object), replayed: true }
      return result.value
    } catch (error: any) {
      await audit({
        action: op.action,
        ...actorFields(),
        platform: op.platform,
        project: op.project,
        number: op.number ?? null,
        outcome: 'error',
        code: String(error?.code ?? 'unavailable'),
        summary: String(error?.message ?? error).slice(0, 300),
        ms: Date.now() - started,
        idempotencyKey: key || undefined
      })
      throw error
    }
  }
  function assertWriteAllowed(platform: string, project: string): void {
    assertWritePolicy(activePolicy, platform, project)
  }
  return { policy: activePolicy, audit, isDryRun, dryRunValue, performWrite, assertWriteAllowed }
}
