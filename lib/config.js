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
