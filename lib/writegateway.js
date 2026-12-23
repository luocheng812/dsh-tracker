/** Shared write governance for the HTTP routes and the tracker agent tool. */
import { AsyncLocalStorage } from 'node:async_hooks'
import { appendAudit, createIdempotency } from './governance.js'
import { PlatformError } from './platforms/errors.js'

/** Attribution for writes dispatched by the agent tool (HTTP route writes leave it empty). */
const actorStore = new AsyncLocalStorage()

/** Run fn with the given {agent, callId} attribution attached to audit records. */
export function runAsAgent(actor, fn) {
  return actorStore.run(actor, fn)
}

/** Non-throwing policy question used where a write step is simply skipped (autoPr / result comment). */
export function writeAllowed(policy, project) {
  return policy.writeEnabled === true && (policy.allowRepos.length === 0 || policy.allowRepos.includes(project))
}

/**
 * Pure write-gate check shared by every write path (platform routes, the agent tool and
 * ticket actions): writeEnabled first, then allowRepos. Throws a PlatformError on refusal.
 */
export function assertWritePolicy(policy, platform, project) {
  if (!policy.writeEnabled) throw new PlatformError('forbidden', 'writes are disabled: set writeEnabled=true in the plugin config', { platform })
  if (policy.allowRepos.length > 0 && !policy.allowRepos.includes(project)) {
    throw new PlatformError('forbidden', `project ${project} is not in allowRepos`, { platform })
  }
}

/** Build the write gateway bound to one plugin context/config. */
export function createWriteGateway({ ctx, config = {}, policy }) {
  const activePolicy = policy
  const actorFields = () => {
    const actor = actorStore.getStore()
    if (!actor) return {}
    return { via: 'agent', ...(actor.agent ? { agent: String(actor.agent) } : {}), ...(actor.callId ? { callId: String(actor.callId) } : {}) }
  }
  const idempotency = createIdempotency(ctx, config)
  const audit = (event) => appendAudit(ctx, config, event).catch(() => {})
  /** Per-request or configured dry-run: validates and returns the plan without any upstream write. */
  function isDryRun(body) {
    return activePolicy.dryRun || body?.dryRun === true
  }
  function dryRunValue(plan) {
    return { dryRun: true, executed: false, plan }
  }

  /**
   * Run one write with the governance cross-cuts:
   *  - dryRun: validate then return the plan, no upstream write, audit outcome dry_run
   *  - idempotencyKey: identical completed key returns the previous result (replayed:true)
   *  - audit: append intent/ok/error entries to the local audit log (best effort)
   * @param {{action:string, platform:string, project:string, number?:any, body:any, plan?:object, run:()=>Promise<any>}} op
   */
  async function performWrite(op) {
    const started = Date.now()
    // Scope caller-supplied keys by the write target: the same raw key used for another
    // action/repo/issue must never replay an unrelated result from the shared cache.
    const rawKey = typeof op.body?.idempotencyKey === 'string' ? op.body.idempotencyKey.trim() : ''
    const key = rawKey ? [String(op.action ?? ''), String(op.platform ?? ''), String(op.project ?? ''), String(op.number ?? ''), rawKey].join('|') : ''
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
        summary: result.replayed ? 'replayed from idempotency cache' : undefined,
        ms: Date.now() - started,
        idempotencyKey: key || undefined
      })
      if (result.replayed) return { ...result.value, replayed: true }
      return result.value
    } catch (error) {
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
  function assertWriteAllowed(platform, project) {
    assertWritePolicy(activePolicy, platform, project)
  }
  return { policy: activePolicy, audit, isDryRun, dryRunValue, performWrite, assertWriteAllowed }
}
