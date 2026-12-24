/** Ticket-engine config normalization: policy switches, repo list and trigger semantics. */
import { PLATFORM_IDS, PLATFORM_META } from '../../shared/platforms-meta.ts'
import type { PlatformId } from '../../shared/contracts.ts'
import { isValidProjectPath } from '../../shared/project-path.ts'

export const TICKET_STATES = ['queued', 'running', 'done', 'failed', 'cancelled', 'skipped']
export const TICKET_TRIGGERS = ['manual', 'mention', 'label']

/** Same platform-aware rule the HTTP routes use: owner/repo, or nested groups where supported. */
export function validTicketProject(project: unknown, platform = 'github'): boolean {
  return isValidProjectPath(platform, project)
}

export interface TicketPolicyConfig {
  enabled: boolean
  autoPr: boolean
  autoRun: boolean
  cleanup: boolean
  archiveSession: boolean
  verifyCommand: string
  verifyTimeoutSec: number
  labels: string[]
  mentions: string[]
  repos: string[]
  preset: string
  timeoutMs: number
}

/** Normalize ticket-related config (all defaults are off / empty unless stated). */
export function ticketPolicy(config: any = {}): TicketPolicyConfig {
  const list = (value: unknown): string[] => (Array.isArray(value) ? value.map((v) => String(v).trim()).filter(Boolean) : [])
  return {
    enabled: config.ticketsEnabled === true,
    autoPr: config.ticketAutoPr === true,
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
