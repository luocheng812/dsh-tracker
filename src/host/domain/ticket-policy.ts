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

export interface TicketPolicyConfig {
  enabled: boolean
  autoPr: boolean
  autoRun: boolean
  cleanup: boolean
  verifyCommand: string
  verifyTimeoutSec: number
  labels: string[]
  mentions: string[]
  repos: string[]
  preset: string
  timeoutMs: number
  /** Max workers running at once (>=1). */
  maxConcurrentTickets: number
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
        : 20 * 60 * 1000,
    maxConcurrentTickets:
      Number.isFinite(Number(config.ticketMaxConcurrent)) && Number(config.ticketMaxConcurrent) > 0
        ? Math.min(32, Math.max(1, Math.floor(Number(config.ticketMaxConcurrent))))
        : 1,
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
