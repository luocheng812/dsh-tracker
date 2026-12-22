/** Adapter registry: one entry per configured platform account, plus a capability matrix. */
import { PlatformError } from './errors.js'
import { createGithubAdapter, CAPABILITIES as GITHUB_CAPABILITIES } from './github.js'
import { createGiteeAdapter, CAPABILITIES as GITEE_CAPABILITIES } from './gitee.js'

const FACTORIES = { github: createGithubAdapter, gitee: createGiteeAdapter }

/**
 * @param {Array<{platform:'github'|'gitee', token?: string, apiBase?: string, label?: string}>} accounts
 * @param {{fetchImpl?: typeof fetch}} [options]
 */
export function createRegistry(accounts = [], { fetchImpl = globalThis.fetch } = {}) {
  const adapters = []
  const problems = []
  for (const account of accounts ?? []) {
    const factory = FACTORIES[account?.platform]
    if (!factory) {
      problems.push({ platform: String(account?.platform ?? ''), code: 'unsupported', message: `platform ${account?.platform} is not supported` })
      continue
    }
    try {
      adapters.push(factory({ token: account.token, apiBase: account.apiBase, fetchImpl }))
    } catch (error) {
      problems.push({ platform: account.platform, code: error?.code ?? 'unavailable', message: error?.message ?? String(error) })
    }
  }
  if (adapters.length === 0 && problems.length === 0) problems.push({ platform: '', code: 'unauthorized', message: 'no GitHub or Gitee account is configured' })

  function byPlatform(platform) {
    const adapter = adapters.find((a) => a.platform === platform)
    if (!adapter) throw new PlatformError('unsupported', `platform ${platform} is not configured`)
    return adapter
  }

  return { adapters, problems, byPlatform, platforms: adapters.map((a) => a.platform) }
}

/**
 * Capability matrix derived from the adapter CAPABILITIES objects so the advertised
 * surface can never drift from the implemented methods. Every listed boolean must be true.
 */
function matrixFrom(capabilities) {
  const groups = {}
  for (const [group, value] of Object.entries(capabilities)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      groups[group] = Object.entries(value)
        .filter(([, enabled]) => enabled === true)
        .map(([name]) => name)
    }
  }
  return { ...groups, reviewVerdicts: [...capabilities.reviewVerdicts] }
}

export const CAPABILITY_MATRIX = {
  github: matrixFrom(GITHUB_CAPABILITIES),
  gitee: matrixFrom(GITEE_CAPABILITIES)
}
