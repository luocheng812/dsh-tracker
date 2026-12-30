/** Ticket-engine config normalization: policy switches, repo list and trigger semantics. */
import { PLATFORM_IDS, PLATFORM_META } from '../../shared/platforms-meta.ts'
import type { PlatformId } from '../../shared/contracts.ts'
import { isValidProjectPath } from '../../shared/project-path.ts'

export const TICKET_STATES = ['queued', 'running', 'waiting_input', 'done', 'failed', 'cancelled', 'skipped']
export const TICKET_TRIGGERS = ['manual', 'mention', 'label']

/** Same platform-aware rule the HTTP routes use: owner/repo, or nested groups where supported. */
export function validTicketProject(project: unknown, platform = 'github'): boolean {
  return isValidProjectPath(platform, project)
}

/** Router/supervisor session config (a persistent DSH session that handles worker help requests). */
export interface TicketRouterConfig {
  /** Enable the Router session. When off, worker help goes directly to the human lead session (if configured). */
  enabled: boolean
  /** Explicit Router session id; empty means auto-create and persist in <stateDir>/router.json. */
  sessionId: string
  /** Router working directory; empty means <stateDir>/router. */
  cwd: string
  /** Session preset for the Router session. */
  preset: string
  /** Human lead session id that the Router escalates to (optional). */
  leadSessionId: string
}

/**
 * Explicit worktree start ref (#7): only plain branch/remote refs, no option injection or path
 * escapes. `origin/main`, `main`, `release/1.2` are fine; `..`, backslashes, whitespace,
 * `?`, `#`, `%` and a leading `-` are not. Invalid refs fall back to the default base with a warning.
 */
export function safeBaseRef(ref: unknown): string | null {
  const text = typeof ref === 'string' ? ref.trim() : ''
  if (!text || text.length > 200) return null
  if (text.startsWith('-') || text.includes('..') || !/^[A-Za-z0-9._/-]+$/.test(text)) return null
  if (text.startsWith('/') || text.endsWith('/') || text.includes('//') || text.startsWith('./') || text.endsWith('/.')) return null
  for (const segment of text.split('/')) {
    if (!segment || segment === '.' || segment.startsWith('-') || segment.endsWith('.')) return null
  }
  return text
}

export interface TicketAutonomy {
  /** Automatically queue a rework round when PR feedback requires changes. Default false. */
  autoRework: boolean
  /** Max automatic rework rounds per ticket before escalating to a human. 1..5, default 2. */
  maxReworkRounds: number
  /** Let the orchestrator mark a draft PR ready when checks pass. Default false. */
  autoReady: boolean
  /** Never auto-merge: merge is always a human decision. */
  autoMerge: false
}

export interface TicketPolicyConfig {
  enabled: boolean
  autoPr: boolean
  waitForChecks: boolean
  autoRun: boolean
  cleanup: boolean
  archiveSession: boolean
  verifyCommand: string
  verifyTimeoutSec: number
  checksTimeoutSec: number
  checksIntervalSec: number
  labels: string[]
  mentions: string[]
  repos: string[]
  preset: string
  timeoutMs: number
  /** Max workers running at once (>=1). */
  maxConcurrentTickets: number
  /** Max concurrent workers per project (0 = unlimited). */
  repoMaxConcurrent: number
  /** Try to rebase a fresh worktree onto the latest base before the worker starts (default off). */
  rebaseBeforeRun: boolean
  /** Worker/Router/Planner preset overrides (empty = policy.preset / 'standard'). */
  workerPreset: string
  plannerPreset: string
  /** Agent autonomy policy: what the orchestrator may do automatically. Conservative by default. */
  autonomy: TicketAutonomy
  /** Seconds a blocking help request may wait for an answer before applying helpTimeoutAction (60..86400). */
  helpTimeoutSec: number
  /** What to do when a blocking help request times out: failed | cancel | stay. */
  helpTimeoutAction: 'failed' | 'cancel' | 'stay'
  /** Router / supervisor session config. */
  router: TicketRouterConfig
}

/** Normalize ticket-related config (all defaults are off / empty unless stated). */
export function ticketPolicy(config: any = {}): TicketPolicyConfig {
  const list = (value: unknown): string[] => (Array.isArray(value) ? value.map((v) => String(v).trim()).filter(Boolean) : [])
  return {
    enabled: config.ticketsEnabled === true,
    autoPr: config.ticketAutoPr === true,
    // CI wait gate (#7): poll the draft PR's checks read-only until they settle. Never merges.
    waitForChecks: config.ticketWaitForChecks === true,
    autoRun: config.ticketAutoRun === true,
    cleanup: config.ticketCleanup === true,
    // Archive the worker DSH session once the ticket settles (default on): a ticket run must not
    // leave a permanent session in the user's session list. Explicit `false` opts out.
    archiveSession: config.ticketArchiveSession !== false,
    // Optional pre-commit acceptance command run in the worktree; non-zero exit fails the ticket
    // and prevents autoPr push/PR. Empty by default (no extra gate beyond what the worker ran).
    verifyCommand: typeof config.ticketVerifyCommand === 'string' ? config.ticketVerifyCommand.trim().slice(0, 500) : '',
    verifyTimeoutSec:
      Number.isFinite(Number(config.ticketVerifyTimeoutSec)) && Number(config.ticketVerifyTimeoutSec) > 0
        ? Math.min(3600, Math.max(10, Number(config.ticketVerifyTimeoutSec)))
        : 600,
    checksTimeoutSec:
      Number.isFinite(Number(config.ticketChecksTimeoutSec)) && Number(config.ticketChecksTimeoutSec) > 0
        ? Math.min(3600, Math.max(60, Number(config.ticketChecksTimeoutSec)))
        : 600,
    checksIntervalSec:
      Number.isFinite(Number(config.ticketChecksIntervalSec)) && Number(config.ticketChecksIntervalSec) > 0
        ? Math.min(300, Math.max(10, Number(config.ticketChecksIntervalSec)))
        : 30,
    labels: list(config.ticketLabels),
    mentions: list(config.ticketMentions),
    repos: list(config.ticketRepos),
    preset: typeof config.ticketPreset === 'string' && config.ticketPreset.trim() ? config.ticketPreset.trim() : 'standard',
    timeoutMs:
      Number.isFinite(Number(config.ticketTimeoutSec)) && Number(config.ticketTimeoutSec) > 0
        ? Math.min(3600, Math.max(30, Number(config.ticketTimeoutSec))) * 1000
        : 20 * 60 * 1000,
    maxConcurrentTickets:
      Number.isFinite(Number(config.ticketMaxConcurrent)) && Number(config.ticketMaxConcurrent) > 0
        ? Math.min(32, Math.max(1, Math.floor(Number(config.ticketMaxConcurrent))))
        : 1,
    repoMaxConcurrent:
      Number.isFinite(Number(config.ticketRepoMaxConcurrent)) && Number(config.ticketRepoMaxConcurrent) > 0
        ? Math.min(32, Math.max(1, Math.floor(Number(config.ticketRepoMaxConcurrent))))
        : 0,
    rebaseBeforeRun: config.ticketRebaseBeforeRun === true,
    workerPreset: typeof config.ticketWorkerPreset === 'string' ? config.ticketWorkerPreset.trim() : '',
    plannerPreset: typeof config.ticketPlannerPreset === 'string' ? config.ticketPlannerPreset.trim() : '',
    autonomy: {
      autoRework: config.ticketAutoRework === true,
      maxReworkRounds:
        Number.isFinite(Number(config.ticketMaxReworkRounds)) && Number(config.ticketMaxReworkRounds) >= 1
          ? Math.min(5, Math.max(1, Math.floor(Number(config.ticketMaxReworkRounds))))
          : 2,
      autoReady: config.ticketAutoReady === true,
      autoMerge: false
    },
    helpTimeoutSec:
      Number.isFinite(Number(config.ticketHelpTimeoutSec)) && Number(config.ticketHelpTimeoutSec) > 0
        ? Math.min(86400, Math.max(60, Math.floor(Number(config.ticketHelpTimeoutSec))))
        : 3600,
    helpTimeoutAction: (['failed', 'cancel', 'stay'] as const).includes(config.ticketHelpTimeoutAction)
      ? config.ticketHelpTimeoutAction
      : 'failed',
    router: {
      enabled: config.ticketRouterEnabled === true,
      sessionId: typeof config.ticketRouterSessionId === 'string' ? config.ticketRouterSessionId.trim() : '',
      cwd: typeof config.ticketRouterCwd === 'string' ? config.ticketRouterCwd.trim() : '',
      preset:
        typeof config.ticketRouterPreset === 'string' && config.ticketRouterPreset.trim() ? config.ticketRouterPreset.trim() : 'standard',
      leadSessionId: typeof config.ticketLeadSessionId === 'string' ? config.ticketLeadSessionId.trim() : ''
    }
  }
}

export interface TicketRepoEntry {
  platform: PlatformId
  project: string
}

/** Normalize ticketRepos entries ('owner/repo' or 'github:owner/repo') to {platform, project}. */
export function ticketRepoList(config: any = {}): TicketRepoEntry[] {
  return ticketPolicy(config).repos.map((entry) => {
    const colon = entry.indexOf(':')
    if (colon > 0) {
      const platform = entry.slice(0, colon)
      const project = entry.slice(colon + 1)
      if ((PLATFORM_IDS as string[]).includes(platform)) return { platform: platform as PlatformId, project }
    }
    return { platform: 'github' as PlatformId, project: entry }
  })
}

/** Platform web host from shared metadata (falls back to the ticket's own host when unknown). */
export function ticketHost(platform: string, explicitHost?: string | null): string {
  if (explicitHost) return explicitHost
  return (PLATFORM_META as Record<string, { host: string } | undefined>)[platform]?.host ?? platform
}
