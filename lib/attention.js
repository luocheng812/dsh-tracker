/** Local repository attention rules (#3): configurable, pure, shared by host snapshot + tool. */

/** Defaults preserve the original behaviour (only dirty + ahead are "needs attention"). */
export const ATTENTION_DEFAULTS = { behind: false, noUpstream: false, staleDays: 0 }

function nonNegInt(value, fallback) {
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback
}

/** Normalize the optional attention settings from plugin config. */
export function attentionPolicy(config = {}) {
  return {
    behind: config.localAttentionBehind === true,
    noUpstream: config.localAttentionNoUpstream === true,
    staleDays: Math.min(3650, nonNegInt(config.localAttentionStaleDays, 0))
  }
}

/** Whole days since a repo's last commit date (YYYY-MM-DD), or null when unknown. */
export function daysSinceCommit(dateText, now = Date.now()) {
  if (!dateText) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateText).trim())
  if (!m) return null
  const at = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  if (!Number.isFinite(at)) return null
  return Math.max(0, Math.floor((now - at) / 86400000))
}

/**
 * Reasons a repo needs attention. dirty + ahead are always on (original behaviour),
 * behind / no-upstream / stale are opt-in so the default stays quiet.
 */
export function attentionReasons(repo, policy = ATTENTION_DEFAULTS, now = Date.now()) {
  const reasons = []
  if (repo.changed && repo.changed.length) reasons.push('dirty')
  if (repo.ahead > 0) reasons.push('ahead')
  if (policy.behind && repo.behind > 0) reasons.push('behind')
  if (policy.noUpstream && !repo.upstream) reasons.push('no-upstream')
  const staleDays = policy.staleDays > 0 ? daysSinceCommit(repo.lastCommit && repo.lastCommit.date, now) : null
  if (staleDays !== null && staleDays >= policy.staleDays) reasons.push('stale')
  return reasons
}

/** Add attention info to one repo (pure; returns a new object). */
export function withAttention(repo, policy = ATTENTION_DEFAULTS, now = Date.now()) {
  const reasons = attentionReasons(repo, policy, now)
  const staleDays = policy.staleDays > 0 ? daysSinceCommit(repo.lastCommit && repo.lastCommit.date, now) : null
  return { ...repo, attention: { needs: reasons.length > 0, reasons, staleDays } }
}

/** Annotate a whole scan snapshot and add the aggregate count/policy fields. */
export function applyAttention(snapshot, config = {}, now = Date.now()) {
  const policy = attentionPolicy(config)
  const repos = snapshot.repos.map((repo) => withAttention(repo, policy, now))
  let count = 0
  for (const repo of repos) if (repo.attention.needs) count++
  return {
    ...snapshot,
    repos,
    counts: { ...snapshot.counts, attention: count },
    attentionPolicy: policy
  }
}
