/** Config → governance policy, account resolution and adapter registry construction shared by routes and tools. */
import type { AccountRef } from '../platforms/registry.ts'
import { createRegistry } from '../platforms/registry.ts'
import { resolveAccountsWithCli } from './config.ts'
import { PLATFORM_META, platformMeta } from '../../shared/platforms-meta.ts'
import type { Policy } from '../../shared/contracts.ts'

/** Normalize the plugin config into the governance policy used by every read/write path.
 * Security default: an empty `allowRepos` denies every write. `['*']` is the only way to
 * allow arbitrary repositories; a non-empty list is an exact allowlist.
 */
export function policyOf(config: any = {}): Policy {
  return {
    writeEnabled: config.writeEnabled === true,
    allowRepos: Array.isArray(config.allowRepos) ? config.allowRepos.map(String) : [],
    dryRun: config.dryRun === true,
    allowHosts: Array.isArray(config.allowHosts) ? config.allowHosts.map(String) : [],
    agentWrites: config.agentWrites === true
  }
}

/** Host allowlist: every platform's built-in API hosts plus configured allowHosts. */
export function allowedHostname(policy: Policy, platform: string, apiBase?: string): boolean {
  if (!apiBase) return true
  let hostname = ''
  try {
    hostname = new URL(apiBase).hostname.toLowerCase()
  } catch {
    return false
  }
  const defaults = platformMeta(platform)?.allowedApiHosts ?? []
  const configured = (policy.allowHosts ?? []).map((h) => String(h).toLowerCase())
  return defaults.includes(hostname) || configured.includes(hostname)
}

/** Drop accounts whose apiBase host is not allowed, reporting one problem per refused account. */
export function filterAccounts(accounts: AccountRef[], policy: Policy) {
  const allowed: AccountRef[] = []
  const problems: { platform: string; code: string; message: string }[] = []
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
export function buildRegistry(accounts: AccountRef[], policy: Policy, { fetchImpl = globalThis.fetch }: { fetchImpl?: typeof fetch } = {}) {
  const { allowed, problems } = filterAccounts(accounts, policy)
  const reg = createRegistry(allowed, { fetchImpl })
  return { ...reg, problems: [...problems, ...reg.problems] }
}

/** Default account loader: DSH credentials, then env, then (GitHub only) the gh CLI keyring. */
export function defaultLoadAccounts(ctx: any, config: any) {
  return resolveAccountsWithCli(ctx, config)
}

export { PLATFORM_META }
