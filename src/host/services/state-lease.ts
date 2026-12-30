/** Instance lease + worker lease helpers: single-writer safety for ~/.dsh-tracker state. */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { stateDir } from './governance.ts'
import { PlatformError } from '../platforms/errors.ts'

export const INSTANCE_LEASE_TTL_MS = 30_000
export const WORKER_LEASE_TTL_MS = 60_000

export interface LeaseRecord {
  instanceId: string
  pid: number
  startedAt: string
  heartbeatAt: string
}

export interface WorkerLease {
  instanceId: string
  pid: number
  startedAt: string
  heartbeatAt: string
}

let cachedInstanceId = ''
/** Stable per-process instance id (used on the state-dir lease and worker leases). */
export function instanceId(): string {
  if (!cachedInstanceId) cachedInstanceId = 'host-' + process.pid + '-' + Math.random().toString(16).slice(2, 10)
  return cachedInstanceId
}

export function instanceLeaseFile(ctx: any, config: any): string {
  return path.join(stateDir(ctx, config), 'LOCK.json')
}

/** True when a lease has not been refreshed within ttlMs. Pure (tests pass explicit now). */
export function leaseIsStale<T extends { heartbeatAt?: string }>(
  lease: T | null | undefined,
  now = Date.now(),
  ttlMs = INSTANCE_LEASE_TTL_MS
): boolean {
  if (!lease || !lease.heartbeatAt) return true
  const at = Date.parse(lease.heartbeatAt)
  if (!Number.isFinite(at)) return true
  return now - at > ttlMs
}

export function sameInstance(lease: LeaseRecord | null | undefined, id = instanceId()): boolean {
  return !!lease && lease.instanceId === id
}

async function readLease(ctx: any, config: any): Promise<LeaseRecord | null> {
  try {
    const raw = JSON.parse(await fs.readFile(instanceLeaseFile(ctx, config), 'utf8'))
    if (raw && typeof raw.instanceId === 'string') return raw as LeaseRecord
  } catch {}
  return null
}

async function writeLease(ctx: any, config: any, lease: LeaseRecord): Promise<void> {
  const file = instanceLeaseFile(ctx, config)
  await fs.mkdir(path.dirname(file), { recursive: true })
  const tmp = file + '.tmp-' + process.pid + '-' + Math.random().toString(16).slice(2)
  await fs.writeFile(tmp, JSON.stringify(lease, null, 2), 'utf8')
  await fs.rename(tmp, file)
}

export interface AcquireResult {
  acquired: boolean
  owner: LeaseRecord | null
  reason?: string
}

/**
 * Acquire (or refresh) the single-instance lease for this stateDir. An existing lease is taken
 * over only when it belongs to this instance or is stale. Two live DSH instances sharing one
 * stateDir therefore cannot both pump/recover tickets.
 */
export async function acquireInstanceLease(ctx: any, config: any, now = new Date()): Promise<AcquireResult> {
  const id = instanceId()
  const current = await readLease(ctx, config)
  if (current && current.instanceId !== id && !leaseIsStale(current, now.getTime(), INSTANCE_LEASE_TTL_MS)) {
    return {
      acquired: false,
      owner: current,
      reason: 'stateDir is owned by another live DSH instance (' + current.instanceId + ', pid ' + current.pid + ')'
    }
  }
  const nowIso = now.toISOString()
  const lease: LeaseRecord = {
    instanceId: id,
    pid: process.pid,
    startedAt: current && current.instanceId === id ? current.startedAt : nowIso,
    heartbeatAt: nowIso
  }
  await writeLease(ctx, config, lease)
  return { acquired: true, owner: lease }
}

/** Refresh the lease only if this instance owns it. */
export async function heartbeatInstanceLease(ctx: any, config: any, now = new Date()): Promise<boolean> {
  const id = instanceId()
  const current = await readLease(ctx, config)
  if (current && current.instanceId !== id) return false
  await writeLease(ctx, config, {
    instanceId: id,
    pid: process.pid,
    startedAt: current && current.instanceId === id ? current.startedAt : now.toISOString(),
    heartbeatAt: now.toISOString()
  })
  return true
}

export async function releaseInstanceLease(ctx: any, config: any): Promise<void> {
  const id = instanceId()
  const current = await readLease(ctx, config)
  if (current && current.instanceId !== id) return
  try {
    await fs.unlink(instanceLeaseFile(ctx, config))
  } catch {}
}

/** Read the current lease (diagnostics / tests). */
export async function readInstanceLease(ctx: any, config: any): Promise<LeaseRecord | null> {
  return readLease(ctx, config)
}

/** Whether another live instance currently owns this stateDir. */
export async function instanceLeaseHeldByOther(ctx: any, config: any, now = Date.now()): Promise<boolean> {
  const current = await readLease(ctx, config)
  return !!current && current.instanceId !== instanceId() && !leaseIsStale(current, now, INSTANCE_LEASE_TTL_MS)
}

/** Build a fresh worker lease for a ticket run. */
export function newWorkerLease(now = new Date()): WorkerLease {
  const iso = now.toISOString()
  return { instanceId: instanceId(), pid: process.pid, startedAt: iso, heartbeatAt: iso }
}

/** Throw a clear forbidden error when this stateDir belongs to another live instance. */
export async function assertInstanceOwner(ctx: any, config: any): Promise<void> {
  if (await instanceLeaseHeldByOther(ctx, config)) {
    throw new PlatformError('conflict', 'stateDir is owned by another live DSH instance; refusing to mutate the ticket queue')
  }
}
