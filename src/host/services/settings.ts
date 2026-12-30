/** Settings surface for the Host plugin: read status, save policy and tokens. */
import path from 'node:path'
import { ENV_NAMES, TOKEN_REFS, resolveToken } from './config.ts'
import { PLATFORM_IDS, PLATFORM_META } from '../../shared/platforms-meta.ts'
import { PlatformError } from '../platforms/errors.ts'
import { isValidProjectEntry, isValidTicketRepoEntry } from '../../shared/project-path.ts'

const { isAbsolute, resolve: resolvePath } = path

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
  'ticketWaitForChecks',
  'ticketCleanup',
  'ticketArchiveSession',
  'ticketVerifyCommand',
  'ticketVerifyTimeoutSec',
  'ticketChecksTimeoutSec',
  'ticketChecksIntervalSec',
  'ticketLabels',
  'ticketMentions',
  'ticketRepos',
  'ticketPreset',
  'ticketTimeoutSec',
  'ticketMaxConcurrent',
  'ticketRouterEnabled',
  'ticketRouterSessionId',
  'ticketRouterCwd',
  'ticketRouterPreset',
  'ticketLeadSessionId',
  'ticketHelpTimeoutSec',
  'ticketHelpTimeoutAction',
  'ticketRepoMaxConcurrent',
  'ticketRebaseBeforeRun',
  'ticketResumeOnRestart',
  'ticketWorkerPreset',
  'ticketPlannerPreset',
  'ticketAutoRework',
  'ticketMaxReworkRounds',
  'ticketAutoReady',
  'ticketOrchestratorSessionId',
  ...PLATFORM_IDS
]

function isObject(value: unknown): value is Record<string, any> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** Raw value plus the token reference / env fallback used to resolve it. */
function platformConfig(config: any, platform: string) {
  const raw = isObject(config?.[platform]) ? config[platform] : {}
  return {
    enabled: raw.enabled !== false,
    tokenRef: typeof raw.tokenRef === 'string' && raw.tokenRef ? raw.tokenRef : TOKEN_REFS[platform as keyof typeof TOKEN_REFS],
    apiBase: typeof raw.apiBase === 'string' ? raw.apiBase : '',
    ...(platform === 'github' && typeof raw.ghCommand === 'string' ? { ghCommand: raw.ghCommand } : {})
  }
}

/** Presence-only credential description; never returns a token value. */
async function describeToken(ctx: any, platform: string, tokenRef: string) {
  let credentials: any = null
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
        envName: ENV_NAMES[platform as keyof typeof ENV_NAMES]
      }
    } catch {}
  }
  let configured = false
  try {
    configured = Boolean(await resolveToken(ctx, { tokenRef, envName: ENV_NAMES[platform as keyof typeof ENV_NAMES] }))
  } catch {}
  return {
    tokenRef,
    configured,
    source: configured ? 'unknown' : null,
    masked: null,
    writable: false,
    envName: ENV_NAMES[platform as keyof typeof ENV_NAMES]
  }
}

function configTarget(ctx: any) {
  let editor: any = null
  try {
    editor = typeof ctx?.get === 'function' ? ctx.get('configEditor') : null
  } catch {}
  const entry = ctx?.fiber?.entry
  return { editor, entry, writable: Boolean(editor && typeof editor.edit === 'function' && entry) }
}

/** Read the whole settings view for the Settings page. */
export async function describeSettings(ctx: any, config: any = {}) {
  const target = configTarget(ctx)
  let credentialsAvailable = false
  try {
    const credentials = typeof ctx?.get === 'function' ? ctx.get('credentials') : null
    credentialsAvailable = Boolean(credentials && typeof credentials.set === 'function' && typeof credentials.unset === 'function')
  } catch {}
  const platformValues: Record<string, any> = {}
  const tokenViews: Record<string, any> = {}
  for (const id of PLATFORM_IDS) {
    const cfg = platformConfig(config, id)
    platformValues[id] = cfg
    tokenViews[id] = await describeToken(ctx, id, cfg.tokenRef)
  }
  const defaultApiBase: Record<string, string> = {}
  for (const id of PLATFORM_IDS) defaultApiBase[id] = PLATFORM_META[id].defaultApiBase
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
      ticketWaitForChecks: config.ticketWaitForChecks === true,
      ticketAutoRun: config.ticketAutoRun === true,
      ticketCleanup: config.ticketCleanup === true,
      ticketArchiveSession: config.ticketArchiveSession !== false,
      ticketVerifyCommand: typeof config.ticketVerifyCommand === 'string' ? config.ticketVerifyCommand : '',
      ticketVerifyTimeoutSec:
        Number.isFinite(Number(config.ticketVerifyTimeoutSec)) && Number(config.ticketVerifyTimeoutSec) > 0
          ? Number(config.ticketVerifyTimeoutSec)
          : 600,
      ticketChecksTimeoutSec:
        Number.isFinite(Number(config.ticketChecksTimeoutSec)) && Number(config.ticketChecksTimeoutSec) > 0
          ? Number(config.ticketChecksTimeoutSec)
          : 600,
      ticketChecksIntervalSec:
        Number.isFinite(Number(config.ticketChecksIntervalSec)) && Number(config.ticketChecksIntervalSec) > 0
          ? Number(config.ticketChecksIntervalSec)
          : 30,
      ticketLabels: Array.isArray(config.ticketLabels) ? config.ticketLabels.map(String) : [],
      ticketMentions: Array.isArray(config.ticketMentions) ? config.ticketMentions.map(String) : [],
      ticketRepos: Array.isArray(config.ticketRepos) ? config.ticketRepos.map(String) : [],
      ticketPreset: typeof config.ticketPreset === 'string' && config.ticketPreset ? config.ticketPreset : 'standard',
      ticketTimeoutSec:
        Number.isFinite(Number(config.ticketTimeoutSec)) && Number(config.ticketTimeoutSec) > 0 ? Number(config.ticketTimeoutSec) : 1200,
      ticketMaxConcurrent:
        Number.isFinite(Number(config.ticketMaxConcurrent)) && Number(config.ticketMaxConcurrent) > 0
          ? Number(config.ticketMaxConcurrent)
          : 1,
      ticketRouterEnabled: config.ticketRouterEnabled === true,
      ticketRouterSessionId: typeof config.ticketRouterSessionId === 'string' ? config.ticketRouterSessionId : '',
      ticketRouterCwd: typeof config.ticketRouterCwd === 'string' ? config.ticketRouterCwd : '',
      ticketRouterPreset:
        typeof config.ticketRouterPreset === 'string' && config.ticketRouterPreset ? config.ticketRouterPreset : 'standard',
      ticketLeadSessionId: typeof config.ticketLeadSessionId === 'string' ? config.ticketLeadSessionId : '',
      ticketHelpTimeoutSec:
        Number.isFinite(Number(config.ticketHelpTimeoutSec)) && Number(config.ticketHelpTimeoutSec) > 0
          ? Number(config.ticketHelpTimeoutSec)
          : 3600,
      ticketHelpTimeoutAction: ['failed', 'cancel', 'stay'].includes(config.ticketHelpTimeoutAction)
        ? config.ticketHelpTimeoutAction
        : 'failed',
      ...platformValues
    },
    tokens: tokenViews,
    platforms: PLATFORM_IDS.map((id) => ({ id, label: PLATFORM_META[id].label, defaultApiBase: PLATFORM_META[id].defaultApiBase })),
    writable: { config: target.writable, tokens: credentialsAvailable },
    defaults: {
      tokenRefs: TOKEN_REFS,
      envNames: ENV_NAMES,
      apiBase: defaultApiBase
    },
    readonly: {
      stateDir: 'TRACKER_STATE_DIR or <LOCALAPPDATA>\\dsh-tracker',
      notes: 'tokens are stored in the DSH credential store and never shown again'
    }
  }
}

function invalid(message: string): never {
  throw new PlatformError('invalid', message)
}

/** Parse and validate one settings save payload. Unknown fields are ignored (older/newer clients). */
export function parseSettingsUpdate(body: any): { patch: Record<string, any>; tokens: Record<string, string>; clearTokens: string[] } {
  if (!isObject(body)) invalid('request body must be a JSON object')
  const patch: Record<string, any> = {}
  const boolKeys = [
    'writeEnabled',
    'dryRun',
    'agentWrites',
    'ticketsEnabled',
    'ticketAutoPr',
    'ticketWaitForChecks',
    'ticketCleanup',
    'ticketArchiveSession',
    'ticketAutoRun',
    'localAttentionBehind',
    'localAttentionNoUpstream'
  ]
  for (const key of boolKeys) {
    if (body[key] === undefined) continue
    if (typeof body[key] !== 'boolean') invalid(key + ' must be a boolean')
    patch[key] = body[key]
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
  if (body.ticketChecksTimeoutSec !== undefined) {
    const seconds = Number(body.ticketChecksTimeoutSec)
    if (!Number.isFinite(seconds) || seconds < 60 || seconds > 3600) invalid('ticketChecksTimeoutSec must be a number between 60 and 3600')
    patch.ticketChecksTimeoutSec = Math.floor(seconds)
  }
  if (body.ticketChecksIntervalSec !== undefined) {
    const seconds = Number(body.ticketChecksIntervalSec)
    if (!Number.isFinite(seconds) || seconds < 10 || seconds > 300) invalid('ticketChecksIntervalSec must be a number between 10 and 300')
    patch.ticketChecksIntervalSec = Math.floor(seconds)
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
  if (body.ticketMaxConcurrent !== undefined) {
    const n = Number(body.ticketMaxConcurrent)
    if (!Number.isFinite(n) || n < 1 || n > 32) invalid('ticketMaxConcurrent must be a number between 1 and 32')
    patch.ticketMaxConcurrent = Math.floor(n)
  }
  for (const key of [
    'ticketRouterEnabled',
    'ticketRouterSessionId',
    'ticketRouterCwd',
    'ticketRouterPreset',
    'ticketLeadSessionId',
    'ticketHelpTimeoutAction'
  ]) {
    if (body[key] === undefined) continue
    if (key === 'ticketRouterEnabled') {
      if (typeof body[key] !== 'boolean') invalid(key + ' must be a boolean')
      patch[key] = body[key]
    } else if (key === 'ticketHelpTimeoutAction') {
      if (!['failed', 'cancel', 'stay'].includes(body[key])) invalid('ticketHelpTimeoutAction must be failed, cancel or stay')
      patch[key] = body[key]
    } else {
      patch[key] = String(body[key] ?? '')
        .trim()
        .slice(0, 200)
    }
  }
  if (body.ticketHelpTimeoutSec !== undefined) {
    const seconds = Number(body.ticketHelpTimeoutSec)
    if (!Number.isFinite(seconds) || seconds < 60 || seconds > 86400) invalid('ticketHelpTimeoutSec must be a number between 60 and 86400')
    patch.ticketHelpTimeoutSec = Math.floor(seconds)
  }
  for (const key of ['ticketLabels', 'ticketMentions', 'ticketRepos']) {
    if (body[key] === undefined) continue
    if (!Array.isArray(body[key])) invalid(key + ' must be an array of strings')
    const list: string[] = []
    for (const raw of body[key]) {
      const item = String(raw ?? '').trim()
      if (!item) continue
      if (key === 'ticketRepos') {
        if (!isValidTicketRepoEntry(item, PLATFORM_IDS)) invalid('ticketRepos entry is not a valid project path: ' + item)
      }
      // Project paths may legitimately exceed 120 chars for nested Gongfeng groups; keep the
      // already-validated path intact (project-path.ts bounds it at 500). Labels/mentions stay short.
      const stored = key === 'ticketRepos' ? item : item.slice(0, 120)
      if (!list.includes(stored)) list.push(stored)
    }
    patch[key] = list
  }
  if (body.allowRepos !== undefined) {
    if (!Array.isArray(body.allowRepos)) invalid('allowRepos must be an array of owner/repo strings')
    const repos: string[] = []
    for (const raw of body.allowRepos) {
      const repo = String(raw ?? '').trim()
      if (!repo) continue
      if (repo !== '*' && !isValidProjectEntry(repo)) invalid(`allowRepos entry must be '*' or a valid project path: ${repo}`)
      if (!repos.includes(repo)) repos.push(repo)
    }
    patch.allowRepos = repos
  }
  if (body.allowHosts !== undefined) {
    if (!Array.isArray(body.allowHosts)) invalid('allowHosts must be an array of hostnames')
    const hosts: string[] = []
    for (const raw of body.allowHosts) {
      const host = String(raw ?? '')
        .trim()
        .toLowerCase()
      if (!host) continue
      if (host.includes('://') || host.includes('/') || !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(host))
        invalid(`allowHosts entry is not a hostname: ${host}`)
      if (!hosts.includes(host)) hosts.push(host)
    }
    patch.allowHosts = hosts
  }
  if (body.localAttentionStaleDays !== undefined) {
    const days = Number(body.localAttentionStaleDays)
    if (!Number.isFinite(days) || days < 0 || days > 3650) invalid('localAttentionStaleDays must be a number between 0 and 3650')
    patch.localAttentionStaleDays = Math.floor(days)
  }
  if (body.localRoots !== undefined) {
    if (!Array.isArray(body.localRoots)) invalid('localRoots must be an array of absolute directory paths')
    const roots: string[] = []
    for (const raw of body.localRoots) {
      const item = String(raw ?? '').trim()
      if (!item) continue
      if (!isAbsolute(item)) invalid(`localRoots entry must be an absolute directory path: ${item}`)
      const resolved = resolvePath(item)
      if (!roots.includes(resolved)) roots.push(resolved)
    }
    patch.localRoots = roots
  }
  for (const platform of PLATFORM_IDS) {
    const raw = body[platform]
    if (raw === undefined) continue
    if (!isObject(raw)) invalid(`${platform} settings must be an object`)
    const next: Record<string, any> = {}
    if (raw.enabled !== undefined) {
      if (typeof raw.enabled !== 'boolean') invalid(`${platform}.enabled must be a boolean`)
      next.enabled = raw.enabled
    }
    if (raw.tokenRef !== undefined) {
      const ref = String(raw.tokenRef ?? '').trim()
      if (!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(ref))
        invalid(`${platform}.tokenRef must be a credential reference like TRACKER_${platform.toUpperCase()}_TOKEN`)
      next.tokenRef = ref
    }
    if (raw.apiBase !== undefined) {
      const api = String(raw.apiBase ?? '').trim()
      if (!api) next.apiBase = ''
      else {
        let url: URL | null = null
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
  const tokens: Record<string, string> = {}
  if (body.tokens !== undefined) {
    if (!isObject(body.tokens)) invalid('tokens must be an object')
    for (const platform of PLATFORM_IDS) {
      const value = body.tokens[platform]
      if (value === undefined || value === null || value === '') continue
      if (typeof value !== 'string') invalid(`tokens.${platform} must be a string`)
      const token = value.trim()
      if (!token) continue
      if (token.length > 4096 || /\s/.test(token)) invalid(`tokens.${platform} is not a valid token (whitespace or too long)`)
      tokens[platform] = token
    }
  }
  const clearTokens: string[] = []
  if (body.clearTokens !== undefined) {
    if (!Array.isArray(body.clearTokens)) invalid('clearTokens must be an array')
    for (const platform of body.clearTokens) {
      if (!PLATFORM_IDS.includes(platform)) invalid(`clearTokens entry is not a platform: ${platform}`)
      if (!clearTokens.includes(platform)) clearTokens.push(platform)
    }
  }
  return { patch, tokens, clearTokens }
}

/** Apply one validated settings save: tokens go to the credential store, policy to the profile config editor. */
export async function saveSettings(ctx: any, config: any, body: any) {
  const { patch, tokens, clearTokens } = parseSettingsUpdate(body)
  const changed: string[] = []
  const tokenPlatforms = Object.keys(tokens)
  const hasPolicy = Object.keys(patch).length > 0
  if (!hasPolicy && tokenPlatforms.length === 0 && clearTokens.length === 0) invalid('nothing to save')

  let credentials: any = null
  try {
    credentials = typeof ctx?.get === 'function' ? ctx.get('credentials') : null
  } catch {}
  if (tokenPlatforms.length && (!credentials || typeof credentials.set !== 'function'))
    throw new PlatformError('unsupported', 'the DSH credential store is not available in this profile')
  if (clearTokens.length && (!credentials || typeof credentials.unset !== 'function'))
    throw new PlatformError('unsupported', 'the DSH credential store is not available in this profile')
  // Validate the config target up front: otherwise tokens could be written and then the
  // policy save fails, leaving a partially applied settings change.
  let target: any = null
  if (hasPolicy) {
    target = configTarget(ctx)
    if (!target.writable)
      throw new PlatformError(
        'unsupported',
        'this profile has no editable plugin configuration (config editor or plugin entry unavailable)'
      )
  }
  for (const platform of clearTokens) {
    const raw = isObject(config?.[platform]) ? config[platform] : {}
    const tokenRef = typeof raw.tokenRef === 'string' && raw.tokenRef ? raw.tokenRef : TOKEN_REFS[platform as keyof typeof TOKEN_REFS]
    await credentials.unset(tokenRef)
    changed.push(`tokens.${platform}`)
  }
  for (const platform of tokenPlatforms) {
    const raw = isObject(config?.[platform]) ? config[platform] : {}
    const tokenRef = typeof raw.tokenRef === 'string' && raw.tokenRef ? raw.tokenRef : TOKEN_REFS[platform as keyof typeof TOKEN_REFS]
    await credentials.set(tokenRef, tokens[platform])
    changed.push(`tokens.${platform}`)
  }
  if (hasPolicy) {
    const { editor, entry } = target
    try {
      await editor.edit(entry, (current: any) => {
        const next: Record<string, any> = { ...(isObject(current) ? current : {}) }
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
          'ticketWaitForChecks',
          'ticketCleanup',
          'ticketArchiveSession',
          'ticketVerifyCommand',
          'ticketVerifyTimeoutSec',
          'ticketChecksTimeoutSec',
          'ticketChecksIntervalSec',
          'ticketLabels',
          'ticketMentions',
          'ticketRepos',
          'ticketPreset',
          'ticketTimeoutSec',
          'ticketMaxConcurrent',
          'ticketRouterEnabled',
          'ticketRouterSessionId',
          'ticketRouterCwd',
          'ticketRouterPreset',
          'ticketLeadSessionId',
          'ticketHelpTimeoutSec',
          'ticketHelpTimeoutAction'
        ]) {
          if (patch[key] !== undefined) next[key] = patch[key]
        }
        for (const platform of PLATFORM_IDS) {
          if (patch[platform] !== undefined) next[platform] = { ...(isObject(next[platform]) ? next[platform] : {}), ...patch[platform] }
        }
        return next
      })
    } catch (error: any) {
      throw new PlatformError('conflict', `could not save plugin configuration: ${String(error?.message ?? error).slice(0, 400)}`)
    }
    for (const key of Object.keys(patch)) changed.push(key)
  }
  return { saved: true, changed }
}
