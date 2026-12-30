/** Health & diagnostics: stuck tickets, queue counts, lease/state checks. Pure derivations, no mutations. */
import { access, constants } from 'node:fs/promises'
import { stateDir } from './governance.ts'
import { readState } from './ticket-store.ts'
import { ticketPolicy } from '../domain/ticket-policy.ts'
import { readInstanceLease, leaseIsStale, instanceId, INSTANCE_LEASE_TTL_MS } from './state-lease.ts'
import { readRouterState } from './router.ts'
import { readPlanners } from './planner.ts'
import { runningTicketIds } from './tickets.ts'
import { reviewStateOf } from './pr-reflow.ts'

export interface HealthReport {
  enabled: boolean
  instanceId: string
  lease: any
  leaseOwner: 'self' | 'other' | 'none' | 'stale'
  stateDirWritable: boolean
  counts: Record<string, number>
  total: number
  running: string[]
  stuck: Array<{ id: string; state: string; reason: string; since: string }>
  blocked: Array<{ id: string; dependsOn: string[] }>
  router: { enabled: boolean; sessionId: string | null; leadSessionId: string | null; previousSessionId?: string }
  planners: number
  reviewStates: Record<string, number>
  warnings: string[]
}

/** Pure: tickets with no update past their timeout, or waiting for missing dependencies. */
export function computeStuck(tickets: any[], policy: any, now = Date.now()): HealthReport['stuck'] {
  const out: HealthReport['stuck'] = []
  const byId = new Map(tickets.map((t: any) => [t.id, t]))
  for (const t of tickets) {
    const updated = Date.parse(String(t.updatedAt || t.createdAt || '')) || 0
    if (t.state === 'running' && now - updated > policy.timeoutMs + 60_000) {
      out.push({
        id: t.id,
        state: t.state,
        reason: 'running with no update for over ' + Math.round(policy.timeoutMs / 1000 + 60) + 's',
        since: t.updatedAt || ''
      })
    }
    if (t.state === 'waiting_input' && now - updated > policy.helpTimeoutSec * 1000 + 60_000) {
      out.push({ id: t.id, state: t.state, reason: 'waiting for help answer past ticketHelpTimeoutSec', since: t.updatedAt || '' })
    }
    if (
      t.state === 'queued' &&
      Array.isArray(t.dependsOn) &&
      t.dependsOn.some((d: string) => !byId.get(d) || byId.get(d).state !== 'done')
    ) {
      out.push({ id: t.id, state: t.state, reason: 'waiting on dependencies: ' + t.dependsOn.join(', '), since: t.updatedAt || '' })
    }
  }
  return out
}

export async function buildHealth(ctx: any, config: any = {}): Promise<HealthReport> {
  const policy = ticketPolicy(config)
  const data = await readState(ctx, config)
  const tickets = data.tickets || []
  const counts: Record<string, number> = {}
  for (const t of tickets) counts[t.state] = (counts[t.state] || 0) + 1
  const countsTotal = tickets.length
  const lease = await readInstanceLease(ctx, config)
  const leaseOwner = !lease
    ? 'none'
    : lease.instanceId === instanceId()
      ? 'self'
      : leaseIsStale(lease, Date.now(), INSTANCE_LEASE_TTL_MS)
        ? 'stale'
        : 'other'
  let stateDirWritable = true
  try {
    await access(stateDir(ctx, config), constants.W_OK)
  } catch {
    stateDirWritable = false
  }
  const routerState = await readRouterState(ctx, config).catch(() => null)
  const planners = await readPlanners(ctx, config).catch(() => ({}))
  const reviewStates: Record<string, number> = {}
  for (const t of tickets) {
    if (t.prNumber) {
      const st = reviewStateOf(t).stage
      reviewStates[st] = (reviewStates[st] || 0) + 1
    }
  }
  const warnings: string[] = []
  if (!policy.enabled) warnings.push('ticket engine is disabled (ticketsEnabled=false)')
  if (leaseOwner === 'other') warnings.push('stateDir is owned by another live DSH instance')
  if (!stateDirWritable) warnings.push('stateDir is not writable')
  if (leaseOwner === 'self' && lease && leaseIsStale(lease, Date.now(), INSTANCE_LEASE_TTL_MS))
    warnings.push('instance lease heartbeat is stale')
  for (const s of computeStuck(tickets, policy)) warnings.push(s.id + ': ' + s.reason)
  return {
    enabled: policy.enabled,
    instanceId: instanceId(),
    lease,
    leaseOwner,
    stateDirWritable,
    counts,
    total: countsTotal,
    running: runningTicketIds(),
    stuck: computeStuck(tickets, policy),
    blocked: tickets
      .filter((t: any) => t.state === 'queued' && Array.isArray(t.dependsOn) && t.dependsOn.length)
      .map((t: any) => ({ id: t.id, dependsOn: t.dependsOn })),
    router: {
      enabled: policy.router.enabled,
      sessionId: policy.router.sessionId || routerState?.sessionId || null,
      leadSessionId: policy.router.leadSessionId || null,
      ...(routerState?.previousSessionId ? { previousSessionId: routerState.previousSessionId } : {})
    },
    planners: Object.keys(planners).length,
    reviewStates,
    warnings
  }
}
