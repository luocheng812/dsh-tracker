/** Adapter registry: one entry per configured platform account, plus a capability matrix. */
import { PlatformError } from './errors.js'
import { createGithubAdapter } from './github.js'
import { createGiteeAdapter } from './gitee.js'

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

/** Static capability matrix for the UI, without constructing adapters. */
export const CAPABILITY_MATRIX = {
  github: {
    issues: ['list', 'detail', 'create', 'update', 'comment'],
    milestones: ['list', 'create', 'update', 'delete'],
    pulls: ['list', 'detail', 'diff', 'comment', 'approve', 'request_changes', 'merge', 'close', 'reopen'],
    reviewVerdicts: ['approve', 'request_changes', 'comment']
  },
  gitee: {
    issues: ['list', 'detail', 'create', 'update', 'comment'],
    milestones: ['list', 'create', 'update', 'delete'],
    pulls: ['list', 'detail', 'diff', 'comment', 'force_review', 'test_pass', 'merge', 'close', 'reopen'],
    reviewVerdicts: ['force']
  }
}
