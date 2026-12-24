/** Ticket-engine config normalization: policy switches, repo list and trigger semantics. */
export const TICKET_STATES = ['queued', 'running', 'done', 'failed', 'cancelled', 'skipped']
export const TICKET_TRIGGERS = ['manual', 'mention', 'label']

/** Same plain owner/repo rule the HTTP routes use. */
const PROJECT_RE = /^[\p{L}\p{N}_.-]{1,100}\/[\p{L}\p{N}_.-]{1,100}$/u
export function validTicketProject(project) {
  if (!PROJECT_RE.test(String(project ?? ''))) return false
  const [owner, repo] = String(project).split('/')
  return owner !== '.' && owner !== '..' && repo !== '.' && repo !== '..'
}

/** Normalize ticket-related config (all defaults are off / empty unless stated). */
export function ticketPolicy(config = {}) {
  const list = (value) => (Array.isArray(value) ? value.map((v) => String(v).trim()).filter(Boolean) : [])
  return {
    enabled: config.ticketsEnabled === true,
    autoPr: config.ticketAutoPr === true,
    autoRun: config.ticketAutoRun === true,
    cleanup: config.ticketCleanup === true,
    // Optional pre-commit acceptance command run in the worktree; non-zero exit fails the ticket
    // and prevents autoPr push/PR. Empty by default (no extra gate beyond what the worker ran).
    verifyCommand: typeof config.ticketVerifyCommand === 'string' ? config.ticketVerifyCommand.trim().slice(0, 500) : '',
    verifyTimeoutSec:
      Number.isFinite(Number(config.ticketVerifyTimeoutSec)) && Number(config.ticketVerifyTimeoutSec) > 0
        ? Math.min(3600, Math.max(10, Number(config.ticketVerifyTimeoutSec)))
        : 600,
    labels: list(config.ticketLabels),
    mentions: list(config.ticketMentions),
    repos: list(config.ticketRepos),
    preset: typeof config.ticketPreset === 'string' && config.ticketPreset.trim() ? config.ticketPreset.trim() : 'standard',
    timeoutMs:
      Number.isFinite(Number(config.ticketTimeoutSec)) && Number(config.ticketTimeoutSec) > 0
        ? Math.min(3600, Math.max(30, Number(config.ticketTimeoutSec))) * 1000
        : 20 * 60 * 1000
  }
}

/** Normalize ticketRepos entries ('owner/repo' or 'github:owner/repo') to {platform, project}. */
export function ticketRepoList(config = {}) {
  return ticketPolicy(config).repos.map((entry) => {
    const colon = entry.indexOf(':')
    if (colon > 0) {
      const platform = entry.slice(0, colon)
      const project = entry.slice(colon + 1)
      if (platform === 'github' || platform === 'gitee') return { platform, project }
    }
    return { platform: 'github', project: entry }
  })
}
