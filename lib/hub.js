/** Shared host policy/registry helpers used by both the HTTP routes and the agent tool. */
import { createRegistry } from './platforms/registry.js'
import { resolveAccountsWithCli } from './config.js'

/** Normalize the plugin config into the governance policy used by every read/write path. */
export function policyOf(config = {}) {
  return {
    writeEnabled: config.writeEnabled === true,
    allowRepos: Array.isArray(config.allowRepos) ? config.allowRepos.map(String) : [],
    dryRun: config.dryRun === true,
    allowHosts: Array.isArray(config.allowHosts) ? config.allowHosts.map(String) : [],
    agentWrites: config.agentWrites === true
  }
}

/** Host allowlist: built-in API hosts plus configured allowHosts. */
export function allowedHostname(policy, platform, apiBase) {
  if (!apiBase) return true
  let hostname = ''
  try {
    hostname = new URL(apiBase).hostname.toLowerCase()
  } catch {
    return false
  }
  const defaults = platform === 'github' ? ['api.github.com'] : ['gitee.com']
  const configured = (policy.allowHosts ?? []).map((h) => String(h).toLowerCase())
  return defaults.includes(hostname) || configured.includes(hostname)
}

/** Drop accounts whose apiBase host is not allowed, reporting one problem per refused account. */
export function filterAccounts(accounts, policy) {
  const allowed = []
  const problems = []
  for (const account of accounts ?? []) {
    if (account?.apiBase && !allowedHostname(policy, account.platform, account.apiBase)) {
      problems.push({
        platform: String(account.platform ?? ''),
        code: 'forbidden',
        message: `apiBase host for ${account.platform} is not in allowHosts; configure allowHosts to permit it`
      })
      continue
    }
    allowed.push(account)
  }
  return { allowed, problems }
}

/** Build the adapter registry from an account list, applying the allowHosts policy and stamping problems. */
export function buildRegistry(accounts, policy, { fetchImpl = globalThis.fetch } = {}) {
  const { allowed, problems } = filterAccounts(accounts, policy)
  const reg = createRegistry(allowed, { fetchImpl })
  return { ...reg, problems: [...problems, ...reg.problems] }
}

/** Default account loader: DSH credentials, then env, then (GitHub only) the gh CLI keyring. */
export function defaultLoadAccounts(ctx, config) {
  return resolveAccountsWithCli(ctx, config)
}
