/** Project reference helpers shared by HTTP routes, agent tools and the ticket engine. */
import { PlatformError } from '../platforms/errors.ts'
import { PLATFORM_META } from '../../shared/platforms-meta.ts'
import type { ProjectRef } from '../../shared/contracts.ts'
import { isValidProjectPath } from '../../shared/project-path.ts'

/** Issue / PR / milestone numbers are interpolated into upstream URL paths: bounded plain ids only. */
export function pathId(value: unknown, name = 'number'): string {
  const text = String(value ?? '').trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(text))
    throw new PlatformError('invalid', `${name} must be a plain id (letters, digits, _ or -)`)
  return text
}

/**
 * Parse a project path for a platform. GitHub/Gitee are exactly owner/repo; platforms with
 * nestedGroups (Gongfeng) accept group/subgroup/.../repo. Paths are interpolated into upstream
 * URL paths, so backslashes, queries, hashes, whitespace, percent signs and dot segments are
 * rejected before any adapter call. Unicode letters are allowed (Gitee Chinese repo names).
 */
export function splitProject(platform: string, project: string): ProjectRef {
  if (!isValidProjectPath(platform, project)) {
    throw new PlatformError(
      'invalid',
      platform === 'gongfeng' ? 'project must be a plain group/.../repo path' : 'project must be a plain owner/repo',
      { platform }
    )
  }
  const segments = String(project).split('/')
  const [owner, ...rest] = segments
  const repo = rest.join('/')
  const host = PLATFORM_META[platform as keyof typeof PLATFORM_META]?.host ?? ''
  return { platform, host, path: segments.join('/'), id: segments.join('/'), owner, repo }
}
