/** Read-only local git inspection for the "my repositories" workbench. */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const GIT_TIMEOUT = 8000
const SCAN_TTL = 15000

/** Run one git command; returns trimmed stdout or null when git fails. */
async function git(dir, args) {
  try {
    const { stdout } = await execFileAsync('git', ['-C', dir, '-c', 'core.quotepath=false', ...args], {
      encoding: 'utf8',
      timeout: GIT_TIMEOUT,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024
    })
    return String(stdout).replace(/\r?\n$/, '')
  } catch {
    return null
  }
}

/** Default scan roots: every DSH workspace path and its parent directory. */
export function rootsFromWorkspaces(registry) {
  const out = []
  let list = []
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
export function normalizeRoots(value) {
  if (!Array.isArray(value)) return []
  const out = []
  for (const raw of value) {
    const item = String(raw ?? '').trim()
    if (!item || !path.isAbsolute(item)) continue
    const resolved = path.resolve(item)
    if (!out.includes(resolved)) out.push(resolved)
  }
  return out
}

/** Resolve the roots to scan: explicit config wins, else DSH workspaces (+ parents). */
export function resolveScanRoots(ctx, config = {}) {
  const configured = normalizeRoots(config.localRoots)
  if (configured.length) return { roots: configured, source: 'config' }
  let registry = null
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
export function dirWithinScanRoots(ctx, config, dir) {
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
export function candidateRepos(roots) {
  const out = []
  const seen = new Set()
  for (const root of roots) {
    let stat = null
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
    let entries = []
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
function changeCode(xy, fallback) {
  const pair = String(xy || '')
  if (pair === '??') return '??'
  if (pair === 'U' || pair[0] === 'U' || pair[1] === 'U') return 'U'
  if (pair[0] === 'D' && pair[1] === 'D') return 'U'
  if (pair[0] === 'A' && pair[1] === 'A') return 'U'
  for (const ch of ['R', 'C', 'A', 'D', 'M']) if (pair[0] === ch) return ch
  for (const ch of ['R', 'C', 'A', 'D', 'M']) if (pair[1] === ch) return ch
  return fallback || pair.trim() || 'M'
}

/** Parse porcelain v2 --branch output into branch / upstream / ahead-behind / changed files. */
export function parseStatus(stdout) {
  const info = { branch: '', detached: false, upstream: '', ahead: 0, behind: 0, hasCommits: true, changed: [] }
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

function cleanRemote(remote) {
  if (!remote) return ''
  // Strip credentials from https remotes before they reach the browser.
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

function slugOf(remote) {
  const m = /(?:gitee\.com|github\.com)[:/]([^/]+)\/([^/]+?)(?:\.git)?$/.exec(remote || '')
  return m ? m[1] + '/' + m[2] : ''
}

function platformOf(remote) {
  if (/gitee\.com/.test(remote || '')) return 'gitee'
  if (/github\.com/.test(remote || '')) return 'github'
  return ''
}

/** Read one repository's summary (2 git calls). */
export async function readRepo(dir) {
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
    platform: platformOf(remote)
  }
}

/** Read a repository's detail: recent commits, branches, numstat and stash count. */
export async function readRepoDetail(dir) {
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
    .map((line) => {
      const p = line.split('\x1f')
      return { sha: p[0] || '', date: p[1] || '', author: p[2] || '', subject: p[3] || '' }
    })
  const branches = (branchesText || '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const p = line.split('\x1f')
      return { name: p[0] || '', sha: p[1] || '', date: p[2] || '' }
    })
  // `git diff HEAD` is the net line delta of the worktree against the last commit, so a
  // staged-only change still has counts and staged+unstaged edits on the same hunk are not
  // double-counted. A repo without commits yet has no HEAD: use the staged diff then, and
  // fall back to unstaged diffs if even that is unavailable.
  const baseText = netText !== null ? netText : stagedText !== null ? stagedText : ''
  const numstatByFile = new Map()
  for (const text of [baseText]) {
    for (const line of (text || '').split(/\r?\n/).filter(Boolean)) {
      const p = line.split('\t')
      const entry = { add: p[0] === '-' ? null : Number(p[0]) || 0, del: p[1] === '-' ? null : Number(p[1]) || 0, file: p.slice(2).join('\t') }
      const prev = numstatByFile.get(entry.file)
      if (prev) {
        prev.add = prev.add === null ? null : entry.add === null ? null : prev.add + entry.add
        prev.del = prev.del === null ? null : entry.del === null ? null : prev.del + entry.del
      } else numstatByFile.set(entry.file, entry)
    }
  }
  const numstat = [...numstatByFile.values()]
  const unpushed = (unpushedText || '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const p = line.split('\x1f')
      return { sha: p[0] || '', date: p[1] || '', author: p[2] || '', subject: p[3] || '' }
    })
  return { commits, branches, numstat, unpushed, stash: (stashText || '').split(/\r?\n/).filter(Boolean).length }
}

/** Run a promise pool with bounded concurrency. */
async function pool(items, limit, worker) {
  const results = new Array(items.length)
  let next = 0
  async function run() {
    while (next < items.length) {
      const i = next++
      results[i] = await worker(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run))
  return results
}

let cache = { at: 0, key: '', value: null }

/**
 * Scan configured/derived roots and return every repository's live summary.
 * A small TTL cache keeps repeated page loads cheap.
 */
export async function scanRepos(ctx, config = {}, { force = false } = {}) {
  const { roots, source } = resolveScanRoots(ctx, config)
  const key = roots.join('\n')
  const now = Date.now()
  if (!force && cache.value && cache.key === key && now - cache.at < SCAN_TTL) return cache.value
  const dirs = candidateRepos(roots)
  const repos = (await pool(dirs, 8, (dir) => readRepo(dir))).filter(Boolean)
  const counts = { total: repos.length, dirty: 0, ahead: 0, noUpstream: 0, noCommits: 0 }
  for (const repo of repos) {
    if (repo.changed.length) counts.dirty++
    if (repo.ahead > 0) counts.ahead++
    if (!repo.upstream) counts.noUpstream++
    if (!repo.hasCommits) counts.noCommits++
  }
  const value = { at: new Date().toISOString(), roots, source, counts, repos }
  cache = { at: now, key, value }
  return value
}

/** Invalidate the scan cache (tests / explicit refresh). */
export function clearScanCache() {
  cache = { at: 0, key: '', value: null }
}

/** Find a scanned repo by its directory; only directories from the scan are readable. */
export async function findRepo(ctx, config, dir) {
  const wanted = String(dir || '').trim()
  if (!wanted) return null
  const snapshot = await scanRepos(ctx, config)
  const hit = snapshot.repos.find((repo) => repo.dir === wanted)
  return hit || null
}

/** True when a value is a list of absolute directory strings (settings validation). */
export function validateRoots(value) {
  if (!Array.isArray(value)) return { ok: false, message: 'localRoots must be an array of absolute directory paths' }
  const roots = []
  for (const raw of value) {
    const item = String(raw ?? '').trim()
    if (!item) continue
    if (!path.isAbsolute(item)) return { ok: false, message: 'localRoots entries must be absolute directory paths: ' + item }
    const resolved = path.resolve(item)
    let stat = null
    try {
      stat = fs.statSync(resolved)
    } catch {}
    if (!stat || !stat.isDirectory()) return { ok: false, message: 'localRoots entry is not a directory: ' + resolved }
    if (!roots.includes(resolved)) roots.push(resolved)
  }
  return { ok: true, value: roots }
}
