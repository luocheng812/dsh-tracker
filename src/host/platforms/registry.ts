/** Adapter registry: one entry per configured platform account, plus a derived capability matrix. */
import type { AccountConfig, PlatformAdapter, PlatformCapabilities, PlatformId } from '../../shared/contracts.ts'
import { PlatformError } from './errors.ts'
import { createGithubAdapter, CAPABILITIES as GITHUB_CAPABILITIES } from './github.ts'
import { createGiteeAdapter, CAPABILITIES as GITEE_CAPABILITIES } from './gitee.ts'
import { createGongfengAdapter, CAPABILITIES as GONGFENG_CAPABILITIES } from './gongfeng.ts'

export interface RegistryProblem {
  platform: string
  code: string
  message: string
}

export interface AccountRef extends AccountConfig {
  apiBase?: string
}

type AdapterFactory = (options: { token: string; apiBase?: string; fetchImpl?: typeof fetch }) => PlatformAdapter

const FACTORIES: Record<string, AdapterFactory> = {
  github: createGithubAdapter,
  gitee: createGiteeAdapter,
  gongfeng: createGongfengAdapter
}

/** Create one adapter per configured account. Unsupported/misconfigured accounts become problems, not crashes. */
export function createRegistry(accounts: AccountRef[] = [], { fetchImpl = globalThis.fetch }: { fetchImpl?: typeof fetch } = {}) {
  const adapters: PlatformAdapter[] = []
  const problems: RegistryProblem[] = []
  for (const account of accounts ?? []) {
    const factory = FACTORIES[account?.platform]
    if (!factory) {
      problems.push({
        platform: String(account?.platform ?? ''),
        code: 'unsupported',
        message: `platform ${account?.platform} is not supported`
      })
      continue
    }
    try {
      adapters.push(factory({ token: account.token, ...(account.apiBase ? { apiBase: account.apiBase } : {}), fetchImpl }))
    } catch (error: any) {
      problems.push({ platform: account.platform, code: error?.code ?? 'unavailable', message: error?.message ?? String(error) })
    }
  }
  if (adapters.length === 0 && problems.length === 0)
    problems.push({ platform: '', code: 'unauthorized', message: 'no GitHub, Gitee or Gongfeng account is configured' })

  function byPlatform(platform: string): PlatformAdapter {
    const adapter = adapters.find((a) => a.platform === platform)
    if (!adapter) throw new PlatformError('unsupported', `platform ${platform} is not configured`)
    return adapter
  }

  return { adapters, problems, byPlatform, platforms: adapters.map((a) => a.platform) }
}

/** Capability matrix derived from the adapter CAPABILITIES objects so the advertised surface cannot drift. */
function matrixFrom(capabilities: PlatformCapabilities) {
  const groups: Record<string, unknown> = {}
  for (const [group, value] of Object.entries(capabilities)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      groups[group] = Object.entries(value as Record<string, boolean>)
        .filter(([, enabled]) => enabled === true)
        .map(([name]) => name)
    }
  }
  return { ...groups, reviewVerdicts: [...capabilities.reviewVerdicts] }
}

export const CAPABILITY_MATRIX: Record<PlatformId, ReturnType<typeof matrixFrom>> = {
  github: matrixFrom(GITHUB_CAPABILITIES as PlatformCapabilities),
  gitee: matrixFrom(GITEE_CAPABILITIES as PlatformCapabilities),
  gongfeng: matrixFrom(GONGFENG_CAPABILITIES as PlatformCapabilities)
}
