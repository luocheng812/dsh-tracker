/** Settings surface for the Project tracker Host plugin: read status, save policy and tokens. */
import path from 'node:path'
import { ENV_NAMES, TOKEN_REFS, resolveToken } from './config.js'

const { isAbsolute, resolve: resolvePath } = path
import { PlatformError } from './platforms/errors.js'

const PLATFORMS = ['github', 'gitee']
const DEFAULT_API = { github: 'https://api.github.com', gitee: 'https://gitee.com/api/v5' }
/** Config keys this page can edit. Anything else in the profile patch stays untouched. */
export const EDITABLE_KEYS = [
  'writeEnabled',
  'agentWrites',
  'allowRepos',
  'dryRun',
  'allowHosts',
  'localRoots',
  'localAttentionBehind',
  'localAttentionNoUpstream',
  'localAttentionStaleDays',
  'ticketsEnabled',
  'ticketAutoRun',
  'ticketAutoPr',
  'ticketCleanup',
  'ticketVerifyCommand',
  'ticketVerifyTimeoutSec',
  'ticketLabels',
  'ticketMentions',
  'ticketRepos',
  'ticketPreset',
  'ticketTimeoutSec',
  'github',
  'gitee'
]

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Raw value plus the token reference / env fallback used to resolve it. */
function platformConfig(config, platform) {
  const raw = isObject(config?.[platform]) ? config[platform] : {}
  return {
    enabled: raw.enabled !== false,
    tokenRef: typeof raw.tokenRef === 'string' && raw.tokenRef ? raw.tokenRef : TOKEN_REFS[platform],
    apiBase: typeof raw.apiBase === 'string' ? raw.apiBase : '',
    ...(platform === 'github' && typeof raw.ghCommand === 'string' ? { ghCommand: raw.ghCommand } : {})
  }
}

/** Presence-only credential description; never returns a token value. */
async function describeToken(ctx, platform, tokenRef) {
  let credentials = null
  try {
    credentials = typeof ctx?.get === 'function' ? ctx.get('credentials') : null
  } catch {}
  if (credentials && typeof credentials.describe === 'function') {
    try {
      const info = await credentials.describe(tokenRef)
      return {
        tokenRef,
        configured: Boolean(info?.configured),
        source: info?.configured ? String(info.source ?? 'unknown') : null,
        masked: typeof info?.masked === 'string' ? info.masked : null,
        writable: info?.writable !== false,
        envName: ENV_NAMES[platform]
      }
    } catch {}
  }
  let configured = false
  try {
    configured = Boolean(await resolveToken(ctx, { tokenRef, envName: ENV_NAMES[platform] }))
  } catch {}
  return { tokenRef, configured, source: configured ? 'unknown' : null, masked: null, writable: false, envName: ENV_NAMES[platform] }
}

function configTarget(ctx) {
  let editor = null
  try {
    editor = typeof ctx?.get === 'function' ? ctx.get('configEditor') : null
  } catch {}
  const entry = ctx?.fiber?.entry
  return { editor, entry, writable: Boolean(editor && typeof editor.edit === 'function' && entry) }
}

/** Read the whole settings view for the Settings page. */
export async function describeSettings(ctx, config = {}) {
  const github = platformConfig(config, 'github')
  const gitee = platformConfig(config, 'gitee')
  const target = configTarget(ctx)
  let credentialsAvailable = false
  try {
    const credentials = typeof ctx?.get === 'function' ? ctx.get('credentials') : null
    credentialsAvailable = Boolean(credentials && typeof credentials.set === 'function' && typeof credentials.unset === 'function')
  } catch {}
  const [githubToken, giteeToken] = await Promise.all([describeToken(ctx, 'github', github.tokenRef), describeToken(ctx, 'gitee', gitee.tokenRef)])
  return {
    values: {
      writeEnabled: config.writeEnabled === true,
      agentWrites: config.agentWrites === true,
      allowRepos: Array.isArray(config.allowRepos) ? config.allowRepos.map(String) : [],
      dryRun: config.dryRun === true,
      allowHosts: Array.isArray(config.allowHosts) ? config.allowHosts.map(String) : [],
      localRoots: Array.isArray(config.localRoots) ? config.localRoots.map(String) : [],
      localAttentionBehind: config.localAttentionBehind === true,
      localAttentionNoUpstream: config.localAttentionNoUpstream === true,
      localAttentionStaleDays: Number.isFinite(Number(config.localAttentionStaleDays)) ? Number(config.localAttentionStaleDays) : 0,
      ticketsEnabled: config.ticketsEnabled === true,
      ticketAutoPr: config.ticketAutoPr === true,
      ticketAutoRun: config.ticketAutoRun === true,
      ticketCleanup: config.ticketCleanup === true,
      ticketVerifyCommand: typeof config.ticketVerifyCommand === 'string' ? config.ticketVerifyCommand : '',
      ticketVerifyTimeoutSec: Number.isFinite(Number(config.ticketVerifyTimeoutSec)) && Number(config.ticketVerifyTimeoutSec) > 0 ? Number(config.ticketVerifyTimeoutSec) : 600,
      ticketLabels: Array.isArray(config.ticketLabels) ? config.ticketLabels.map(String) : [],
      ticketMentions: Array.isArray(config.ticketMentions) ? config.ticketMentions.map(String) : [],
      ticketRepos: Array.isArray(config.ticketRepos) ? config.ticketRepos.map(String) : [],
      ticketPreset: typeof config.ticketPreset === 'string' && config.ticketPreset ? config.ticketPreset : 'standard',
      ticketTimeoutSec: Number.isFinite(Number(config.ticketTimeoutSec)) && Number(config.ticketTimeoutSec) > 0 ? Number(config.ticketTimeoutSec) : 1200,
      github,
      gitee
    },
    tokens: { github: githubToken, gitee: giteeToken },
    writable: { config: target.writable, tokens: credentialsAvailable },
    defaults: {
      tokenRefs: TOKEN_REFS,
      envNames: ENV_NAMES,
      apiBase: DEFAULT_API
    },
    readonly: { stateDir: 'TRACKER_STATE_DIR or <LOCALAPPDATA>\\dsh-tracker', notes: 'tokens are stored in the DSH credential store and never shown again' }
  }
}

function invalid(message) {
  throw new PlatformError('invalid', message)
}

/** Parse and validate one settings save payload. Unknown fields are ignored (older/newer clients). */
export function parseSettingsUpdate(body) {
  if (!isObject(body)) invalid('request body must be a JSON object')
  const patch = {}
  if (body.writeEnabled !== undefined) {
    if (typeof body.writeEnabled !== 'boolean') invalid('writeEnabled must be a boolean')
    patch.writeEnabled = body.writeEnabled
  }
  if (body.dryRun !== undefined) {
    if (typeof body.dryRun !== 'boolean') invalid('dryRun must be a boolean')
    patch.dryRun = body.dryRun
  }
  if (body.agentWrites !== undefined) {
    if (typeof body.agentWrites !== 'boolean') invalid('agentWrites must be a boolean')
    patch.agentWrites = body.agentWrites
  }
  if (body.ticketsEnabled !== undefined) {
    if (typeof body.ticketsEnabled !== 'boolean') invalid('ticketsEnabled must be a boolean')
    patch.ticketsEnabled = body.ticketsEnabled
  }
  if (body.ticketAutoPr !== undefined) {
    if (typeof body.ticketAutoPr !== 'boolean') invalid('ticketAutoPr must be a boolean')
    patch.ticketAutoPr = body.ticketAutoPr
  }
  if (body.ticketCleanup !== undefined) {
    if (typeof body.ticketCleanup !== 'boolean') invalid('ticketCleanup must be a boolean')
    patch.ticketCleanup = body.ticketCleanup
  }
  if (body.ticketVerifyCommand !== undefined) {
    if (typeof body.ticketVerifyCommand !== 'string') invalid('ticketVerifyCommand must be a string')
    patch.ticketVerifyCommand = body.ticketVerifyCommand.trim().slice(0, 500)
  }
  if (body.ticketVerifyTimeoutSec !== undefined) {
    const seconds = Number(body.ticketVerifyTimeoutSec)
    if (!Number.isFinite(seconds) || seconds < 10 || seconds > 3600) invalid('ticketVerifyTimeoutSec must be a number between 10 and 3600')
    patch.ticketVerifyTimeoutSec = Math.floor(seconds)
  }
  if (body.ticketAutoRun !== undefined) {
    if (typeof body.ticketAutoRun !== 'boolean') invalid('ticketAutoRun must be a boolean')
    patch.ticketAutoRun = body.ticketAutoRun
  }
  if (body.ticketTimeoutSec !== undefined) {
    const seconds = Number(body.ticketTimeoutSec)
    if (!Number.isFinite(seconds) || seconds < 30 || seconds > 3600) invalid('ticketTimeoutSec must be a number between 30 and 3600')
    patch.ticketTimeoutSec = Math.floor(seconds)
  }
  if (body.ticketPreset !== undefined) {
    const preset = String(body.ticketPreset ?? '').trim()
    if (!preset) invalid('ticketPreset must be a preset id like standard')
    patch.ticketPreset = preset.slice(0, 60)
  }
  for (const key of ['ticketLabels', 'ticketMentions', 'ticketRepos']) {
    if (body[key] === undefined) continue
    if (!Array.isArray(body[key])) invalid(key + ' must be an array of strings')
    const list = []
    for (const raw of body[key]) {
      const item = String(raw ?? '').trim()
      if (!item) continue
      if (key === 'ticketRepos') {
        const value = item.replace(/^(github|gitee):/, '')
        const segments = value.split('/')
        if (segments.length !== 2 || !segments.every((seg) => /^[\p{L}\p{N}_.-]{1,100}$/u.test(seg) && seg !== '.' && seg !== '..'))
          invalid('ticketRepos entry is not owner/repo: ' + item)
      }
      if (!list.includes(item)) list.push(item.slice(0, 120))
    }
    patch[key] = list
  }
  if (body.allowRepos !== undefined) {
    if (!Array.isArray(body.allowRepos)) invalid('allowRepos must be an array of owner/repo strings')
    const repos = []
    for (const raw of body.allowRepos) {
      const repo = String(raw ?? '').trim()
      if (!repo) continue
      const segments = repo.split('/')
      if (segments.length !== 2 || !segments.every((s) => /^[\p{L}\p{N}_.-]{1,100}$/u.test(s) && s !== '.' && s !== '..')) invalid(`allowRepos entry is not owner/repo: ${repo}`)
      if (!repos.includes(repo)) repos.push(repo)
    }
    patch.allowRepos = repos
  }
  if (body.allowHosts !== undefined) {
    if (!Array.isArray(body.allowHosts)) invalid('allowHosts must be an array of hostnames')
    const hosts = []
    for (const raw of body.allowHosts) {
      const host = String(raw ?? '')
        .trim()
        .toLowerCase()
      if (!host) continue
      if (host.includes('://') || host.includes('/') || !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(host)) invalid(`allowHosts entry is not a hostname: ${host}`)
      if (!hosts.includes(host)) hosts.push(host)
    }
    patch.allowHosts = hosts
  }
  if (body.localAttentionBehind !== undefined) {
    if (typeof body.localAttentionBehind !== 'boolean') invalid('localAttentionBehind must be a boolean')
    patch.localAttentionBehind = body.localAttentionBehind
  }
  if (body.localAttentionNoUpstream !== undefined) {
    if (typeof body.localAttentionNoUpstream !== 'boolean') invalid('localAttentionNoUpstream must be a boolean')
    patch.localAttentionNoUpstream = body.localAttentionNoUpstream
  }
  if (body.localAttentionStaleDays !== undefined) {
    const days = Number(body.localAttentionStaleDays)
    if (!Number.isFinite(days) || days < 0 || days > 3650) invalid('localAttentionStaleDays must be a number between 0 and 3650')
    patch.localAttentionStaleDays = Math.floor(days)
  }
  if (body.localRoots !== undefined) {
    if (!Array.isArray(body.localRoots)) invalid('localRoots must be an array of absolute directory paths')
    const roots = []
    for (const raw of body.localRoots) {
      const item = String(raw ?? '').trim()
      if (!item) continue
      if (!isAbsolute(item)) invalid(`localRoots entry must be an absolute directory path: ${item}`)
      const resolved = resolvePath(item)
      if (!roots.includes(resolved)) roots.push(resolved)
    }
    patch.localRoots = roots
  }
  for (const platform of PLATFORMS) {
    const raw = body[platform]
    if (raw === undefined) continue
    if (!isObject(raw)) invalid(`${platform} settings must be an object`)
    const next = {}
    if (raw.enabled !== undefined) {
      if (typeof raw.enabled !== 'boolean') invalid(`${platform}.enabled must be a boolean`)
      next.enabled = raw.enabled
    }
    if (raw.tokenRef !== undefined) {
      const ref = String(raw.tokenRef ?? '').trim()
      if (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(ref)) invalid(`${platform}.tokenRef must be a credential reference like TRACKER_${platform.toUpperCase()}_TOKEN`)
      next.tokenRef = ref
    }
    if (raw.apiBase !== undefined) {
      const api = String(raw.apiBase ?? '').trim()
      if (!api) next.apiBase = ''
      else {
        let url = null
        try {
          url = new URL(api)
        } catch {}
        if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
          invalid(`${platform}.apiBase must be a plain http(s) URL without credentials, query or hash`)
        next.apiBase = api.replace(/\/+$/, '')
      }
    }
    if (platform === 'github' && raw.ghCommand !== undefined) next.ghCommand = String(raw.ghCommand ?? '').trim()
    if (Object.keys(next).length) patch[platform] = next
  }
  const tokens = {}
  if (body.tokens !== undefined) {
    if (!isObject(body.tokens)) invalid('tokens must be an object')
    for (const platform of PLATFORMS) {
      const value = body.tokens[platform]
      if (value === undefined || value === null || value === '') continue
      if (typeof value !== 'string') invalid(`tokens.${platform} must be a string`)
      const token = value.trim()
      if (!token) continue
      if (token.length > 4096 || /\s/.test(token)) invalid(`tokens.${platform} is not a valid token (whitespace or too long)`)
      tokens[platform] = token
    }
  }
  const clearTokens = []
  if (body.clearTokens !== undefined) {
    if (!Array.isArray(body.clearTokens)) invalid('clearTokens must be an array')
    for (const platform of body.clearTokens) {
      if (!PLATFORMS.includes(platform)) invalid(`clearTokens entry is not a platform: ${platform}`)
      if (!clearTokens.includes(platform)) clearTokens.push(platform)
    }
  }
  return { patch, tokens, clearTokens }
}

/** Apply one validated settings save: tokens go to the credential store, policy to the profile config editor. */
export async function saveSettings(ctx, config, body) {
  const { patch, tokens, clearTokens } = parseSettingsUpdate(body)
  const changed = []
  const tokenPlatforms = Object.keys(tokens)
  const hasPolicy = Object.keys(patch).length > 0
  if (!hasPolicy && tokenPlatforms.length === 0 && clearTokens.length === 0) invalid('nothing to save')

  let credentials = null
  try {
    credentials = typeof ctx?.get === 'function' ? ctx.get('credentials') : null
  } catch {}
  if (tokenPlatforms.length && (!credentials || typeof credentials.set !== 'function'))
    throw new PlatformError('unsupported', 'the DSH credential store is not available in this profile')
  if (clearTokens.length && (!credentials || typeof credentials.unset !== 'function'))
    throw new PlatformError('unsupported', 'the DSH credential store is not available in this profile')
  // Validate the config target up front: otherwise tokens could be written and then the
  // policy save fails, leaving a partially applied settings change.
  let target = null
  if (hasPolicy) {
    target = configTarget(ctx)
    if (!target.writable) throw new PlatformError('unsupported', 'this profile has no editable plugin configuration (config editor or plugin entry unavailable)')
  }
  for (const platform of clearTokens) {
    const raw = isObject(config?.[platform]) ? config[platform] : {}
    const tokenRef = typeof raw.tokenRef === 'string' && raw.tokenRef ? raw.tokenRef : TOKEN_REFS[platform]
    await credentials.unset(tokenRef)
    changed.push(`tokens.${platform}`)
  }
  for (const platform of tokenPlatforms) {
    const raw = isObject(config?.[platform]) ? config[platform] : {}
    const tokenRef = typeof raw.tokenRef === 'string' && raw.tokenRef ? raw.tokenRef : TOKEN_REFS[platform]
    await credentials.set(tokenRef, tokens[platform])
    changed.push(`tokens.${platform}`)
  }
  if (hasPolicy) {
    const { editor, entry } = target
    try {
      await editor.edit(entry, (current) => {
        const next = { ...(isObject(current) ? current : {}) }
        for (const key of [
          'writeEnabled',
          'agentWrites',
          'dryRun',
          'allowRepos',
          'allowHosts',
          'localRoots',
          'localAttentionBehind',
          'localAttentionNoUpstream',
          'localAttentionStaleDays',
          'ticketsEnabled',
          'ticketAutoRun',
          'ticketAutoPr',
          'ticketCleanup',
          'ticketLabels',
          'ticketMentions',
          'ticketRepos',
          'ticketPreset',
          'ticketTimeoutSec'
        ]) {
          if (patch[key] !== undefined) next[key] = patch[key]
        }
        for (const platform of PLATFORMS) {
          if (patch[platform] !== undefined) next[platform] = { ...(isObject(next[platform]) ? next[platform] : {}), ...patch[platform] }
        }
        return next
      })
    } catch (error) {
      throw new PlatformError('conflict', `could not save plugin configuration: ${String(error?.message ?? error).slice(0, 400)}`)
    }
    for (const key of Object.keys(patch)) changed.push(key)
  }
  return { saved: true, changed }
}
