/** Read-only local git inspection for the "my repositories" workbench. */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { PLATFORM_IDS, PLATFORM_META, platformMeta } from '../../shared/platforms-meta.ts'
import type { PlatformId } from '../../shared/contracts.ts'

const GIT_TIMEOUT = 8000
const SCAN_TTL = 15000

/** Run one git command; returns trimmed stdout or null when git fails. */
function git(dir: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      execFile(
        'git',
        ['-C', dir, '-c', 'core.quotepath=false', ...args],
        { encoding: 'utf8', timeout: GIT_TIMEOUT, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
        (error, stdout) => {
          if (error) resolve(null)
          else resolve(String(stdout).replace(/\r?\n$/, ''))
        }
      )
    } catch {
      resolve(null)
    }
  })
}

/** Default scan roots: every DSH workspace path and its parent directory. */
export function rootsFromWorkspaces(registry: any): string[] {
  const out: string[] = []
  let list: any[] = []
  try {
    list = typeof registry?.list === 'function' ? registry.list() : []
  } catch {}
  for (const workspace of Array.isArray(list) ? list : []) {
    const dir = workspace?.path ?? workspace?.dir ?? workspace?.cwd
    if (typeof dir !== 'string' || !path.isAbsolute(dir)) continue
    if (!out.includes(dir)) out.push(dir)
    const parent = path.dirname(dir)
    if (parent !== dir && !out.includes(parent)) out.push(parent)
  }
  return out
}

/**
 * Normalise the configured localRoots (array of absolute directories).
 * Each root is either a git repository itself or a directory whose immediate
 * children are scanned for .git. Relative paths and non-strings are rejected.
 */
export function normalizeRoots(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const raw of value) {
    const item = String(raw ?? '').trim()
    if (!item || !path.isAbsolute(item)) continue
    const resolved = path.resolve(item)
    if (!out.includes(resolved)) out.push(resolved)
  }
  return out
}

/** Resolve the roots to scan: explicit config wins, else DSH workspaces (+ parents). */
export function resolveScanRoots(ctx: any, config: any = {}): { roots: string[]; source: 'config' | 'workspaces' | 'none' } {
  const configured = normalizeRoots(config.localRoots)
  if (configured.length) return { roots: configured, source: 'config' }
  let registry: any = null
  try {
    registry = typeof ctx?.get === 'function' ? ctx.get('workspaceRegistry') : null
  } catch {}
  const roots = rootsFromWorkspaces(registry)
  return { roots, source: roots.length ? 'workspaces' : 'none' }
}

/**
 * True when dir is one of the scan roots or lives inside one. Ticket creation accepts an
 * explicit dir, but only from the configured localRoots / DSH workspace roots — never an
 * arbitrary path elsewhere on the machine.
 */
export function dirWithinScanRoots(ctx: any, config: any, dir: string): boolean {
  const wanted = String(dir ?? '').trim()
  if (!wanted || !path.isAbsolute(wanted)) return false
  const target = path.resolve(wanted)
  const { roots } = resolveScanRoots(ctx, config)
  for (const root of roots) {
    const rel = path.relative(path.resolve(root), target)
    if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) return true
  }
  return false
}

/** List candidate repository directories under the scan roots (depth <= 1). */
export function candidateRepos(roots: string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const root of roots) {
    let stat: fs.Stats | null = null
    try {
      stat = fs.statSync(root)
    } catch {
      continue
    }
    if (!stat.isDirectory()) continue
    if (fs.existsSync(path.join(root, '.git'))) {
      const key = process.platform === 'win32' ? root.toLowerCase() : root
      if (!seen.has(key)) {
        seen.add(key)
        out.push(root)
      }
      continue
    }
    let entries: fs.Dirent[] = []
    try {
      entries = fs.readdirSync(root, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const child = path.join(root, entry.name)
      if (!fs.existsSync(path.join(child, '.git'))) continue
      const key = process.platform === 'win32' ? child.toLowerCase() : child
      if (seen.has(key)) continue
      seen.add(key)
      out.push(child)
    }
  }
  return out
}

/**
 * Collapse a porcelain v2 XY pair to one code the UI can label: staged/unstaged
 * M/A/D/R/C stay readable, conflicts become U, untracked is always ??.
 * A worktree-only modification arrives as ".M" and used to render as a raw ".M" chip.
 */
function changeCode(xy: string, fallback?: string): string {
  const pair = String(xy || '')
  if (pair === '??') return '??'
  if (pair === 'U' || pair[0] === 'U' || pair[1] === 'U') return 'U'
  if (pair[0] === 'D' && pair[1] === 'D') return 'U'
  if (pair[0] === 'A' && pair[1] === 'A') return 'U'
  for (const ch of ['R', 'C', 'A', 'D', 'M']) if (pair[0] === ch) return ch
  for (const ch of ['R', 'C', 'A', 'D', 'M']) if (pair[1] === ch) return ch
  return fallback || pair.trim() || 'M'
}

export interface ChangedFile {
  code: string
  file: string
  from?: string
}

export interface RepoStatus {
  branch: string
  detached: boolean
  upstream: string
  ahead: number
  behind: number
  hasCommits: boolean
  changed: ChangedFile[]
}

/** Parse porcelain v2 --branch output into branch / upstream / ahead-behind / changed files. */
export function parseStatus(stdout: string | null | undefined): RepoStatus {
  const info: RepoStatus = { branch: '', detached: false, upstream: '', ahead: 0, behind: 0, hasCommits: true, changed: [] }
  if (!stdout) return info
  for (const line of stdout.split(/\r?\n/)) {
    if (line.startsWith('# branch.head ')) {
      const name = line.slice('# branch.head '.length).trim()
      if (name === '(detached)') info.detached = true
      else info.branch = name
    } else if (line.startsWith('# branch.oid ')) {
      const oid = line.slice('# branch.oid '.length).trim()
      if (oid === '(initial)') info.hasCommits = false
    } else if (line.startsWith('# branch.upstream ')) {
      info.upstream = line.slice('# branch.upstream '.length).trim()
    } else if (line.startsWith('# branch.ab ')) {
      const m = /\+(\d+)\s+-(\d+)/.exec(line)
      if (m) {
        info.ahead = Number(m[1]) || 0
        info.behind = Number(m[2]) || 0
      }
    } else if (line.startsWith('1 ')) {
      const parts = line.split(' ')
      const xy = parts[1] || '..'
      const file = parts.slice(8).join(' ')
      info.changed.push({ code: changeCode(xy), file })
    } else if (line.startsWith('2 ')) {
      const parts = line.split(' ')
      const xy = parts[1] || 'R.'
      // Rename entries have <XY> <sub> <mH> <mI> <mW> <hH> <hI> <Rscore> before '<path>\t<origPath>'.
      const [file, orig] = parts.slice(9).join(' ').split('\t')
      info.changed.push({ code: changeCode(xy, 'R'), file: file || '', from: orig || undefined })
    } else if (line.startsWith('? ')) {
      info.changed.push({ code: '??', file: line.slice(2) })
    } else if (line.startsWith('u ')) {
      const parts = line.split(' ')
      const file = parts.slice(10).join(' ')
      info.changed.push({ code: 'U', file })
    }
  }
  if (info.detached && !info.branch) info.branch = '(detached HEAD)'
  return info
}

/** Strip credentials from https remotes before they reach the browser. */
export function cleanRemote(remote: string | null | undefined): string {
  if (!remote) return ''
  try {
    const url = new URL(remote)
    if (url.username || url.password) {
      url.username = ''
      url.password = ''
      return url.toString()
    }
  } catch {}
  return String(remote)
}

/** Every hostname (web + git) that belongs to a configured platform, longest first. */
const PLATFORM_HOSTS: { host: string; platform: PlatformId }[] = (() => {
  const byHost = new Map<string, PlatformId>()
  for (const id of PLATFORM_IDS) {
    const meta = PLATFORM_META[id]
    for (const host of [meta.host, ...meta.allowedApiHosts]) {
      const lower = host.toLowerCase()
      // API-only hosts (api.github.com) are not clone hosts.
      if (lower.startsWith('api.')) continue
      if (!byHost.has(lower)) byHost.set(lower, id)
    }
  }
  return [...byHost.entries()].map(([host, platform]) => ({ host, platform })).sort((a, b) => b.host.length - a.host.length)
})()

export interface RemoteInfo {
  /** Hostname without user/port. */
  host: string
  /** Repository path without leading slash or .git suffix; empty when not a recognised project remote. */
  path: string
  /** Configured platform id, or '' when the host does not belong to a configured platform. */
  platform: string
}

function platformOfHost(host: string): PlatformId | '' {
  const lower = host.toLowerCase()
  for (const entry of PLATFORM_HOSTS) {
    if (lower === entry.host) return entry.platform
  }
  return ''
}

/**
 * Parse https / ssh / scp-like / git remotes for every host in PLATFORM_META. GitHub and Gitee
 * keep the original owner/repo (exactly two segments) shape; other platforms accept sub-groups.
 */
export function parseRemote(remote: string | null | undefined): RemoteInfo {
  const text = String(remote ?? '').trim()
  if (!text) return { host: '', path: '', platform: '' }
  let host = ''
  let pathname = ''
  try {
    const scp = /^(?:[^@/:]+@)?([A-Za-z0-9.-]+\.[A-Za-z]{2,}):(.+)$/.exec(text)
    if (!text.includes('://') && scp) {
      host = scp[1]
      pathname = scp[2]
    } else {
      const url = new URL(text)
      host = url.hostname
      pathname = url.pathname
    }
  } catch {
    return { host: '', path: '', platform: '' }
  }
  host = host.toLowerCase()
  const platform = platformOfHost(host)
  let clean = pathname
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '')
  const segments = clean.split('/').filter(Boolean)
  if (!platform) return { host, path: '', platform: '' }
  if (platform === 'github' || platform === 'gitee') {
    if (segments.length !== 2) return { host, path: '', platform }
  } else if (segments.length < 2) {
    return { host, path: '', platform }
  }
  clean = segments.join('/')
  return { host, path: clean, platform }
}

export function slugOf(remote: string | null | undefined): string {
  return parseRemote(remote).path
}

export function platformOf(remote: string | null | undefined): string {
  return parseRemote(remote).platform
}

/** Hostname of a clone remote (even when the platform is not configured). */
export function hostOf(remote: string | null | undefined): string {
  return parseRemote(remote).host
}

export interface RepoSummary {
  name: string
  dir: string
  branch: string
  detached: boolean
  hasCommits: boolean
  upstream: string
  ahead: number
  behind: number
  changed: ChangedFile[]
  lastCommit: { sha: string; date: string; author: string; subject: string }
  remote: string
  slug: string
  platform: string
  host: string
}

/** Read one repository's summary (2 git calls). */
export async function readRepo(dir: string): Promise<RepoSummary | null> {
  const [statusText, logText] = await Promise.all([
    git(dir, ['status', '--porcelain=v2', '--branch', '--untracked-files=normal']),
    git(dir, ['log', '-1', '--format=%h\x1f%cs\x1f%an\x1f%s'])
  ])
  if (statusText === null) return null
  const status = parseStatus(statusText)
  const fields = (logText || '').split('\x1f')
  const remote = cleanRemote(await git(dir, ['remote', 'get-url', 'origin']))
  return {
    name: path.basename(dir),
    dir,
    branch: status.branch || '(no branch)',
    detached: status.detached,
    hasCommits: status.hasCommits,
    upstream: status.upstream,
    ahead: status.ahead,
    behind: status.behind,
    changed: status.changed,
    lastCommit: { sha: fields[0] || '', date: fields[1] || '', author: fields[2] || '', subject: fields[3] || '' },
    remote,
    slug: slugOf(remote),
    platform: platformOf(remote),
    host: hostOf(remote)
  }
}

export interface CommitInfo {
  sha: string
  date: string
  author: string
  subject: string
}
export interface BranchInfo {
  name: string
  sha: string
  date: string
}
export interface NumstatEntry {
  add: number | null
  del: number | null
  file: string
}
export interface RepoDetail {
  commits: CommitInfo[]
  branches: BranchInfo[]
  numstat: NumstatEntry[]
  unpushed: CommitInfo[]
  stash: number
}

/** Read a repository's detail: recent commits, branches, numstat and stash count. */
export async function readRepoDetail(dir: string): Promise<RepoDetail> {
  const [commitsText, branchesText, netText, stagedText, stashText, unpushedText] = await Promise.all([
    git(dir, ['log', '-12', '--format=%h\x1f%cs\x1f%an\x1f%s']),
    git(dir, ['for-each-ref', 'refs/heads', '--format=%(refname:short)\x1f%(objectname:short)\x1f%(committerdate:short)']),
    git(dir, ['diff', 'HEAD', '--numstat', '--no-renames']),
    git(dir, ['diff', '--cached', '--numstat', '--no-renames']),
    git(dir, ['stash', 'list']),
    git(dir, ['log', '@{u}..HEAD', '--format=%h\x1f%cs\x1f%an\x1f%s'])
  ])
  const commits = (commitsText || '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line): CommitInfo => {
      const p = line.split('\x1f')
      return { sha: p[0] || '', date: p[1] || '', author: p[2] || '', subject: p[3] || '' }
    })
  const branches = (branchesText || '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line): BranchInfo => {
      const p = line.split('\x1f')
      return { name: p[0] || '', sha: p[1] || '', date: p[2] || '' }
    })
  // `git diff HEAD` is the net line delta of the worktree against the last commit, so a
  // staged-only change still has counts and staged+unstaged edits on the same hunk are not
  // double-counted. A repo without commits yet has no HEAD: use the staged diff then, and
  // fall back to unstaged diffs if even that is unavailable.
  const baseText = netText !== null ? netText : stagedText !== null ? stagedText : ''
  const numstatByFile = new Map<string, NumstatEntry>()
  for (const text of [baseText]) {
    for (const line of (text || '').split(/\r?\n/).filter(Boolean)) {
      const p = line.split('\t')
      const entry: NumstatEntry = {
        add: p[0] === '-' ? null : Number(p[0]) || 0,
        del: p[1] === '-' ? null : Number(p[1]) || 0,
        file: p.slice(2).join('\t')
      }
      const prev = numstatByFile.get(entry.file)
      if (prev) {
        if (prev.add !== null) prev.add = entry.add === null ? null : prev.add + entry.add
        if (prev.del !== null) prev.del = entry.del === null ? null : prev.del + entry.del
      } else numstatByFile.set(entry.file, entry)
    }
  }
  const numstat = [...numstatByFile.values()]
  const unpushed = (unpushedText || '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line): CommitInfo => {
      const p = line.split('\x1f')
      return { sha: p[0] || '', date: p[1] || '', author: p[2] || '', subject: p[3] || '' }
    })
  return { commits, branches, numstat, unpushed, stash: (stashText || '').split(/\r?\n/).filter(Boolean).length }
}

/** Run a promise pool with bounded concurrency. */
async function pool<T, R>(items: T[], limit: number, worker: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  async function run(): Promise<void> {
    while (next < items.length) {
      const i = next++
      results[i] = await worker(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run))
  return results
}

export interface ScanCounts {
  total: number
  dirty: number
  ahead: number
  noUpstream: number
  noCommits: number
}
export interface ScanSnapshot {
  at: string
  roots: string[]
  source: 'config' | 'workspaces' | 'none'
  counts: ScanCounts
  repos: RepoSummary[]
}

let cache: { at: number; key: string; value: ScanSnapshot | null } = { at: 0, key: '', value: null }

/**
 * Scan configured/derived roots and return every repository's live summary.
 * A small TTL cache keeps repeated page loads cheap.
 */
export async function scanRepos(ctx: any, config: any = {}, { force = false }: { force?: boolean } = {}): Promise<ScanSnapshot> {
  const { roots, source } = resolveScanRoots(ctx, config)
  const key = roots.join('\n')
  const now = Date.now()
  if (!force && cache.value && cache.key === key && now - cache.at < SCAN_TTL) return cache.value
  const dirs = candidateRepos(roots)
  const repos = (await pool(dirs, 8, (dir) => readRepo(dir))).filter((repo): repo is RepoSummary => Boolean(repo))
  const counts: ScanCounts = { total: repos.length, dirty: 0, ahead: 0, noUpstream: 0, noCommits: 0 }
  for (const repo of repos) {
    if (repo.changed.length) counts.dirty++
    if (repo.ahead > 0) counts.ahead++
    if (!repo.upstream) counts.noUpstream++
    if (!repo.hasCommits) counts.noCommits++
  }
  const value: ScanSnapshot = { at: new Date().toISOString(), roots, source, counts, repos }
  cache = { at: now, key, value }
  return value
}

/** Invalidate the scan cache (tests / explicit refresh). */
export function clearScanCache(): void {
  cache = { at: 0, key: '', value: null }
}

/** Find a scanned repo by its directory; only directories from the scan are readable. */
export async function findRepo(ctx: any, config: any, dir: string): Promise<RepoSummary | null> {
  const wanted = String(dir || '').trim()
  if (!wanted) return null
  const snapshot = await scanRepos(ctx, config)
  const hit = snapshot.repos.find((repo) => repo.dir === wanted)
  return hit || null
}

/** True when a value is a list of absolute directory strings (settings validation). */
export function validateRoots(value: unknown): { ok: true; value: string[] } | { ok: false; message: string } {
  if (!Array.isArray(value)) return { ok: false, message: 'localRoots must be an array of absolute directory paths' }
  const roots: string[] = []
  for (const raw of value) {
    const item = String(raw ?? '').trim()
    if (!item) continue
    if (!path.isAbsolute(item)) return { ok: false, message: 'localRoots entries must be absolute directory paths: ' + item }
    const resolved = path.resolve(item)
    let stat: fs.Stats | null = null
    try {
      stat = fs.statSync(resolved)
    } catch {}
    if (!stat || !stat.isDirectory()) return { ok: false, message: 'localRoots entry is not a directory: ' + resolved }
    if (!roots.includes(resolved)) roots.push(resolved)
  }
  return { ok: true, value: roots }
}

export { platformMeta }
