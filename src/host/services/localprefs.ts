/** Local repository preferences (#35): pin / group / ignore, stored in stateDir/localPrefs.json. Local only — never a remote write. */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { stateDir } from './governance.ts'

export const LOCAL_PREFS_FILE = 'localPrefs.json'
export const MAX_GROUP_LENGTH = 40

export interface RepoPref {
  pinned: boolean
  group: string
  ignored: boolean
}

export interface LocalPrefs {
  v: 1
  repos: Record<string, RepoPref>
}

/** Default preference for a repository with no stored entry. */
export function defaultPref(): RepoPref {
  return { pinned: false, group: '', ignored: false }
}

/** Normalize the stored shape: { v: 1, repos: { [dir]: { pinned, group, ignored } } }. */
export function normalizePrefs(raw: any): LocalPrefs {
  const src = raw && typeof raw === 'object' ? raw : {}
  const repos = src.repos && typeof src.repos === 'object' ? src.repos : {}
  const out: Record<string, RepoPref> = {}
  for (const [dir, value] of Object.entries(repos)) {
    if (!dir || !value || typeof value !== 'object') continue
    const v = value as any
    out[dir] = {
      pinned: v.pinned === true,
      group: typeof v.group === 'string' ? v.group.trim().slice(0, MAX_GROUP_LENGTH) : '',
      ignored: v.ignored === true
    }
  }
  return { v: 1, repos: out }
}

/** Preference for one repository (defaults when absent). */
export function prefFor(prefs: any, dir: string): RepoPref {
  const hit = normalizePrefs(prefs).repos[dir]
  return hit ? { ...hit } : defaultPref()
}

function invalid(message: string): Error {
  return Object.assign(new Error(message), { code: 'invalid' })
}

/** Validate a partial update; throws a plain Error with a code so the route can map it to 400. */
export function validatePrefPatch(patch: any): Partial<RepoPref> {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw invalid('preference patch must be an object')
  const allowed = ['pinned', 'group', 'ignored']
  for (const key of Object.keys(patch)) if (!allowed.includes(key)) throw invalid('unknown preference field: ' + key)
  const out: Partial<RepoPref> = {}
  if (patch.pinned !== undefined) {
    if (typeof patch.pinned !== 'boolean') throw invalid('pinned must be a boolean')
    out.pinned = patch.pinned
  }
  if (patch.ignored !== undefined) {
    if (typeof patch.ignored !== 'boolean') throw invalid('ignored must be a boolean')
    out.ignored = patch.ignored
  }
  if (patch.group !== undefined) {
    if (typeof patch.group !== 'string') throw invalid('group must be a string')
    const group = patch.group.trim()
    if (group.length > MAX_GROUP_LENGTH) throw invalid('group must be at most ' + MAX_GROUP_LENGTH + ' characters')
    out.group = group
  }
  return out
}

/** Apply a partial update to one repo, dropping the entry when everything returns to defaults. */
export function updatePref(prefs: any, dir: string, patch: Partial<RepoPref>): LocalPrefs {
  const next = normalizePrefs(prefs)
  const current = prefFor(next, dir)
  const merged = { ...current, ...patch }
  const clean: RepoPref = {
    pinned: merged.pinned === true,
    group: String(merged.group ?? '')
      .trim()
      .slice(0, MAX_GROUP_LENGTH),
    ignored: merged.ignored === true
  }
  if (!clean.pinned && !clean.group && !clean.ignored) delete next.repos[dir]
  else next.repos[dir] = clean
  return next
}

export function prefsPath(ctx: any, config: any = {}): string {
  return path.join(stateDir(ctx, config), LOCAL_PREFS_FILE)
}

/** Read local preferences; missing or corrupt files read as empty and are not overwritten. */
export async function readLocalPrefs(ctx: any, config: any = {}): Promise<LocalPrefs> {
  try {
    const text = await fs.readFile(prefsPath(ctx, config), 'utf8')
    return normalizePrefs(JSON.parse(text))
  } catch {
    return { v: 1, repos: {} }
  }
}

/** Persist atomically (temp + rename in stateDir). */
export async function writeLocalPrefs(ctx: any, config: any, prefs: any) {
  const file = prefsPath(ctx, config)
  await fs.mkdir(path.dirname(file), { recursive: true })
  const value = { v: 1, updatedAt: new Date().toISOString(), repos: normalizePrefs(prefs).repos }
  const tmp = file + '.tmp-' + process.pid + '-' + Math.random().toString(16).slice(2)
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), 'utf8')
  await fs.rename(tmp, file)
  return value
}
