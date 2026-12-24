/**
 * Project path rules shared by Host services/domain and the browser client.
 * Every platform uses "owner/repo"; GitLab-style platforms (Gongfeng) also have nested
 * groups ("group/subgroup/repo"). Segments are interpolated into upstream URL paths, so only
 * a conservative character set is accepted; '.' and '..' are never valid segments.
 */
import type { PlatformId } from './contracts.ts'
import { PLATFORM_META } from './platforms-meta.ts'

export const PROJECT_SEGMENT_RE = /^[\p{L}\p{N}_.-]{1,100}$/u
export const MAX_PROJECT_SEGMENTS = 20
export const MAX_PROJECT_LENGTH = 500

/** Does the platform support nested groups (more than owner/repo)? */
export function supportsNestedGroups(platform: string): boolean {
  return (PLATFORM_META as Record<string, { nestedGroups?: boolean } | undefined>)[platform]?.nestedGroups === true
}

/** Valid, bounded project path for a platform. Does not trim: callers pass user input as given. */
export function isValidProjectPath(platform: string, project: unknown): boolean {
  const text = String(project ?? '')
  if (!text || text.length > MAX_PROJECT_LENGTH) return false
  const segments = text.split('/')
  const max = supportsNestedGroups(platform) ? MAX_PROJECT_SEGMENTS : 2
  if (segments.length < 2 || segments.length > max) return false
  return segments.every((s) => PROJECT_SEGMENT_RE.test(s) && s !== '.' && s !== '..')
}

/** Platform-neutral variant for settings allowlists that carry no platform column. */
export function isValidProjectEntry(project: unknown): boolean {
  const text = String(project ?? '')
  if (!text || text.length > MAX_PROJECT_LENGTH) return false
  const segments = text.split('/')
  if (segments.length < 2 || segments.length > MAX_PROJECT_SEGMENTS) return false
  return segments.every((s) => PROJECT_SEGMENT_RE.test(s) && s !== '.' && s !== '..')
}

/** Validate a "platform:project" ticketRepos entry; entries without a known prefix default to github. */
export function isValidTicketRepoEntry(entry: unknown, platformIds: readonly string[]): boolean {
  const text = String(entry ?? '')
  const colon = text.indexOf(':')
  let platform: string = 'github'
  let project = text
  if (colon > 0) {
    const candidate = text.slice(0, colon)
    if (platformIds.includes(candidate)) {
      platform = candidate
      project = text.slice(colon + 1)
    }
  }
  return isValidProjectPath(platform, project)
}

/** Export a typed guard for metadata consumers. */
export function isPlatformId(value: string): value is PlatformId {
  return Object.prototype.hasOwnProperty.call(PLATFORM_META, value)
}
