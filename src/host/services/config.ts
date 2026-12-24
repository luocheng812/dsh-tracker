/** Configuration schema and secret resolution for the Host plugin. Tokens are never logged. */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { PLATFORM_IDS, PLATFORM_META, platformMeta } from '../../shared/platforms-meta.ts'
import type { AccountConfig, PlatformId } from '../../shared/contracts.ts'

/** Default token reference names used by the plugin. */
export const TOKEN_REFS: Record<PlatformId, string> = Object.fromEntries(
  PLATFORM_IDS.map((id) => [id, PLATFORM_META[id].tokenRef])
) as Record<PlatformId, string>
export const ENV_NAMES: Record<PlatformId, string> = Object.fromEntries(
  PLATFORM_IDS.map((id) => [id, PLATFORM_META[id].envName])
) as Record<PlatformId, string>

/**
 * Resolve a token from DSH credentials, then the environment. Never logs values.
 * Plaintext tokens in plugin config are intentionally NOT accepted: config is not a secret store.
 */
export async function resolveToken(ctx: any, { tokenRef, envName }: { tokenRef?: string; envName?: string } = {}): Promise<string> {
  let credentials: any = null
  try {
    credentials = typeof ctx?.get === 'function' ? ctx.get('credentials') : ctx?.credentials
  } catch {}
  if (credentials && tokenRef) {
    try {
      if (typeof credentials.resolve === 'function') {
        const hit = await credentials.resolve(tokenRef)
        if (hit && hit.value) return String(hit.value)
      }
    } catch {}
    try {
      const record = typeof credentials.readRecord === 'function' ? await credentials.readRecord(tokenRef) : null
      const payload = record?.payload
      const value = typeof payload === 'string' ? payload : (payload?.token ?? payload?.accessToken ?? payload?.value)
      if (value) return String(value)
    } catch {}
  }
  if (envName && process.env[envName]) return process.env[envName] as string
  return ''
}

/** Build the accounts list for the registry from plugin config and the host's credentials. */
export async function resolveAccounts(ctx: any, config: any = {}): Promise<AccountConfig[]> {
  const accounts: AccountConfig[] = []
  for (const id of PLATFORM_IDS) {
    const meta = platformMeta(id)
    if (!meta) continue
    const raw = config?.[meta.configKey] ?? {}
    if (raw?.enabled === false) continue
    const token = await resolveToken(ctx, { tokenRef: raw?.tokenRef ?? meta.tokenRef, envName: meta.envName })
    if (token) accounts.push({ platform: id, token, ...(raw?.apiBase ? { apiBase: raw.apiBase } : {}) })
  }
  return accounts
}

/** Read the GitHub token from the host gh CLI keyring (which is how the login was set up). */
export function readGhToken(ghCommand?: string): string {
  const candidates = ghCommand
    ? [ghCommand]
    : ([process.env.GH_PATH, 'C:/Program Files/GitHub CLI/gh.exe', 'gh'].filter(Boolean) as string[])
  for (const command of candidates) {
    if (command.includes('/') || command.includes('\\')) {
      try {
        if (!fs.existsSync(command)) continue
      } catch {
        continue
      }
    }
    try {
      const out = execFileSync(command, ['auth', 'token'], { encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'pipe'] })
      const token = String(out).trim()
      if (token) return token
    } catch {}
  }
  return ''
}

/** Resolve accounts including the GitHub CLI keyring fallback. */
export async function resolveAccountsWithCli(ctx: any, config: any = {}): Promise<AccountConfig[]> {
  const accounts = await resolveAccounts(ctx, config)
  const github = config?.github ?? {}
  if (github.enabled !== false && !accounts.some((a) => a.platform === 'github')) {
    const token = readGhToken(github.ghCommand)
    if (token) accounts.unshift({ platform: 'github', token, ...(github.apiBase ? { apiBase: github.apiBase } : {}) })
  }
  return accounts
}
