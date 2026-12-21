import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

/** Configuration schema and secret resolution for the Project hub Host plugin. */

/** Resolve a token from explicit config, then DSH credentials, then environment. Never logs values. */
export async function resolveToken(ctx, { platform, tokenRef, envName, explicit }) {
  if (explicit) return String(explicit)
  let credentials = null
  try {
    credentials = typeof ctx.get === 'function' ? ctx.get('credentials') : ctx.credentials
  } catch {}
  if (credentials && tokenRef) {
    try {
      // DSH credentials resolves a reference name (an API key / env-style name) through resolve().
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
  if (envName && process.env[envName]) return process.env[envName]
  return ''
}

/** Default token reference names used by the plugin. */
export const TOKEN_REFS = { github: 'PROJECT_HUB_GITHUB_TOKEN', gitee: 'PROJECT_HUB_GITEE_TOKEN' }
export const ENV_NAMES = { github: 'GITHUB_TOKEN', gitee: 'GITEE_TOKEN' }

/**
 * Build the accounts list for the registry from plugin config and the host's credentials.
 * @param {any} ctx
 * @param {{github?: {tokenRef?: string, token?: string, apiBase?: string, enabled?: boolean}, gitee?: {tokenRef?: string, token?: string, apiBase?: string, enabled?: boolean}}} config
 */
export async function resolveAccounts(ctx, config = {}) {
  const accounts = []
  const github = config.github ?? {}
  if (github.enabled !== false) {
    const token = await resolveToken(ctx, { platform: 'github', tokenRef: github.tokenRef ?? TOKEN_REFS.github, envName: ENV_NAMES.github, explicit: github.token })
    if (token) accounts.push({ platform: 'github', token, apiBase: github.apiBase || undefined })
  }
  const gitee = config.gitee ?? {}
  if (gitee.enabled !== false) {
    const token = await resolveToken(ctx, { platform: 'gitee', tokenRef: gitee.tokenRef ?? TOKEN_REFS.gitee, envName: ENV_NAMES.gitee, explicit: gitee.token })
    if (token) accounts.push({ platform: 'gitee', token, apiBase: gitee.apiBase || undefined })
  }
  return accounts
}
/** Read the GitHub token from the host gh CLI keyring (which is how the login was set up). */
export function readGhToken(ghCommand) {
  // An explicit ghCommand must exist; only when none is given try known locations and PATH.
  const candidates = ghCommand ? [ghCommand] : [process.env.GH_PATH, 'C:/Program Files/GitHub CLI/gh.exe', 'gh'].filter(Boolean)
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
export async function resolveAccountsWithCli(ctx, config = {}) {
  const accounts = await resolveAccounts(ctx, config)
  const github = config.github ?? {}
  if (github.enabled !== false && !accounts.some((a) => a.platform === 'github')) {
    const token = readGhToken(github.ghCommand)
    if (token) accounts.unshift({ platform: 'github', token, apiBase: github.apiBase || undefined })
  }
  return accounts
}
