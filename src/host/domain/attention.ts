/** Local repository attention rules (#3): configurable, pure, shared by host snapshot + tool. */

export interface AttentionPolicy {
  behind: boolean
  noUpstream: boolean
  staleDays: number
}

/** Defaults preserve the original behaviour (only dirty + ahead are "needs attention"). */
export const ATTENTION_DEFAULTS: AttentionPolicy = { behind: false, noUpstream: false, staleDays: 0 }

function nonNegInt(value: unknown, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback
}

/** Normalize the optional attention settings from plugin config. */
export function attentionPolicy(config: any = {}): AttentionPolicy {
  return {
    behind: config.localAttentionBehind === true,
    noUpstream: config.localAttentionNoUpstream === true,
    staleDays: Math.min(3650, nonNegInt(config.localAttentionStaleDays, 0))
  }
}

/** Whole days since a repo's last commit date (YYYY-MM-DD), or null when unknown. */
export function daysSinceCommit(dateText: string | null | undefined, now: number = Date.now()): number | null {
  if (!dateText) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateText).trim())
  if (!m) return null
  const at = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  if (!Number.isFinite(at)) return null
  return Math.max(0, Math.floor((now - at) / 86400000))
}

/** Minimal repo shape needed by the attention rules. */
export interface AttentionRepo {
  changed?: unknown[]
  ahead?: number
  behind?: number
  upstream?: string
  lastCommit?: { date?: string }
}

export interface AttentionInfo {
  needs: boolean
  reasons: string[]
  staleDays: number | null
}

/**
 * Reasons a repo needs attention. dirty + ahead are always on (original behaviour),
 * behind / no-upstream / stale are opt-in so the default stays quiet.
 */
export function attentionReasons(repo: AttentionRepo, policy: AttentionPolicy = ATTENTION_DEFAULTS, now: number = Date.now()): string[] {
  const reasons: string[] = []
  if (repo.changed && repo.changed.length) reasons.push('dirty')
  if ((repo.ahead ?? 0) > 0) reasons.push('ahead')
  if (policy.behind && (repo.behind ?? 0) > 0) reasons.push('behind')
  if (policy.noUpstream && !repo.upstream) reasons.push('no-upstream')
  const staleDays = policy.staleDays > 0 ? daysSinceCommit(repo.lastCommit && repo.lastCommit.date, now) : null
  if (staleDays !== null && staleDays >= policy.staleDays) reasons.push('stale')
  return reasons
}

/** Add attention info to one repo (pure; returns a new object). */
export function withAttention<T extends AttentionRepo>(
  repo: T,
  policy: AttentionPolicy = ATTENTION_DEFAULTS,
  now: number = Date.now()
): T & { attention: AttentionInfo } {
  const reasons = attentionReasons(repo, policy, now)
  const staleDays = policy.staleDays > 0 ? daysSinceCommit(repo.lastCommit && repo.lastCommit.date, now) : null
  return { ...repo, attention: { needs: reasons.length > 0, reasons, staleDays } }
}

/** Annotate a whole scan snapshot and add the aggregate count/policy fields. */
export function applyAttention(snapshot: any, config: any = {}, now: number = Date.now()) {
  const policy = attentionPolicy(config)
  const repos = (snapshot.repos as AttentionRepo[]).map((repo) => withAttention(repo, policy, now))
  let count = 0
  for (const repo of repos) if (repo.attention.needs) count++
  return {
    ...snapshot,
    repos,
    counts: { ...snapshot.counts, attention: count },
    attentionPolicy: policy
  }
}
