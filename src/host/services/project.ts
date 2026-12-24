/** Project reference helpers shared by HTTP routes, agent tools and the ticket engine. */
import { PlatformError } from '../platforms/errors.ts'
import { PLATFORM_META } from '../../shared/platforms-meta.ts'
import type { ProjectRef } from '../../shared/contracts.ts'

/** Issue / PR / milestone numbers are interpolated into upstream URL paths: bounded plain ids only. */
export function pathId(value: unknown, name = 'number'): string {
  const text = String(value ?? '').trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(text))
    throw new PlatformError('invalid', `${name} must be a plain id (letters, digits, _ or -)`)
  return text
}

/** Project refs use owner/repo on every platform; host comes from platform metadata. */
export function splitProject(platform: string, project: string): ProjectRef {
  const segments = String(project).split('/')
  if (segments.length !== 2) throw new PlatformError('invalid', 'project must be a plain owner/repo', { platform })
  // owner/repo are interpolated into upstream URL paths. Backslashes are treated as
  // slashes by WHATWG URL parsing, and ?/# change the path — so reject them explicitly.
  // Unicode letters are allowed for Gitee repositories that use Chinese names.
  if (!segments.every((s) => /^[\p{L}\p{N}_.-]{1,100}$/u.test(s) && s !== '.' && s !== '..')) {
    throw new PlatformError('invalid', 'project must be a plain owner/repo', { platform })
  }
  const [owner, repo] = segments as [string, string]
  const host = PLATFORM_META[platform as keyof typeof PLATFORM_META]?.host ?? ''
  return { platform, host, path: `${owner}/${repo}`, id: `${owner}/${repo}`, owner, repo }
}
