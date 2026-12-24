/**
 * Platform registry metadata shared by Host (account resolution, settings, allowHosts) and the browser
 * client (settings form, filters, labels). Adding a platform means adding one entry here + one adapter.
 */
import type { PlatformId } from './contracts.ts'

export interface PlatformMeta {
  id: PlatformId
  label: string
  /** Web host used for repository web URLs when the platform does not report one. */
  host: string
  defaultApiBase: string
  tokenRef: string
  envName: string
  /** Hostnames accepted for a configured apiBase of this platform (in addition to allowHosts). */
  allowedApiHosts: string[]
  /** Environment/config key holding an API base override. */
  configKey: string
  /** Nested groups allowed in project paths (e.g. Gongfeng group/subgroup/repo). */
  nestedGroups?: boolean
}

export const PLATFORM_META: Record<PlatformId, PlatformMeta> = {
  github: {
    id: 'github',
    label: 'GitHub',
    host: 'github.com',
    defaultApiBase: 'https://api.github.com',
    tokenRef: 'TRACKER_GITHUB_TOKEN',
    envName: 'GITHUB_TOKEN',
    allowedApiHosts: ['api.github.com'],
    configKey: 'github'
  },
  gitee: {
    id: 'gitee',
    label: 'Gitee',
    host: 'gitee.com',
    defaultApiBase: 'https://gitee.com/api/v5',
    tokenRef: 'TRACKER_GITEE_TOKEN',
    envName: 'GITEE_TOKEN',
    allowedApiHosts: ['gitee.com'],
    configKey: 'gitee'
  },
  gongfeng: {
    id: 'gongfeng',
    label: '工蜂',
    host: 'git.woa.com',
    defaultApiBase: 'https://git.woa.com/api/v3',
    tokenRef: 'TRACKER_GONGFENG_TOKEN',
    envName: 'GONGFENG_TOKEN',
    allowedApiHosts: ['git.woa.com', 'git.code.tencent.com'],
    configKey: 'gongfeng',
    nestedGroups: true
  }
}

export const PLATFORM_IDS = Object.keys(PLATFORM_META) as PlatformId[]

export function platformMeta(id: string): PlatformMeta | null {
  return (PLATFORM_META as Record<string, PlatformMeta | undefined>)[id] ?? null
}

export function platformLabel(id: string): string {
  return platformMeta(id)?.label ?? id
}
