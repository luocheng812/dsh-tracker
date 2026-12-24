/** Local git routes: repository scan, detail, per-repo preferences and local↔remote branch links. */
import { PlatformError } from '../platforms/errors.ts'
import { findRepo, readRepoDetail, scanRepos } from '../services/localgit.ts'
import { applyAttention, withAttention, attentionPolicy } from '../domain/attention.ts'
import { readLocalPrefs, updatePref, validatePrefPatch, writeLocalPrefs } from '../services/localprefs.ts'
import { buildBranchLinks, linkCandidateIssueNumbers, matchPulls } from '../domain/links.ts'
import { PREFIX, jsonResponse, splitProject, type RouteContext } from './context.ts'

export function registerLocalRoutes(r: RouteContext): void {
  const { routes, ctx, config, audit, registry, readJson, wrap } = r

  routes.push({
    path: `${PREFIX}/local`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const force = url.searchParams.get('refresh') === '1'
      const snapshot = await scanRepos(ctx, config, { force })
      return jsonResponse({ ok: true, value: applyAttention(snapshot, config) })
    })
  })

  routes.push({
    path: `${PREFIX}/local/repo`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const dir = url.searchParams.get('dir') || ''
      const repo = await findRepo(ctx, config, dir)
      if (!repo) throw new PlatformError('not_found', 'repository is not in the configured local scan')
      const detail = await readRepoDetail(repo.dir)
      return jsonResponse({ ok: true, value: withAttention({ ...repo, ...detail }, attentionPolicy(config)) })
    })
  })

  // Local repository preferences: pin / group / ignore. Stored in stateDir only — never a remote write.
  routes.push({
    path: `${PREFIX}/local/prefs`,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      if (request.method === 'GET') {
        const value = await readLocalPrefs(ctx, config)
        return jsonResponse({ ok: true, value: { repos: value.repos } })
      }
      const body = await readJson(request)
      const dir = String(body?.dir ?? '').trim()
      if (!dir) throw new PlatformError('invalid', 'dir is required')
      const repo = await findRepo(ctx, config, dir)
      if (!repo) throw new PlatformError('not_found', 'repository is not in the configured local scan')
      const patch: Record<string, any> = {}
      for (const key of ['pinned', 'group', 'ignored']) if (body[key] !== undefined) patch[key] = body[key]
      let clean
      try {
        clean = validatePrefPatch(patch)
      } catch (error: any) {
        throw new PlatformError('invalid', error.message)
      }
      const before = await readLocalPrefs(ctx, config)
      const next = updatePref(before, repo.dir, clean)
      const saved = await writeLocalPrefs(ctx, config, next)
      const pref = saved.repos[repo.dir] ?? { pinned: false, group: '', ignored: false }
      await audit({
        action: 'local.prefs',
        platform: repo.platform || '',
        project: repo.slug || '',
        outcome: 'ok',
        summary: 'set ' + Object.keys(clean).join(',') + ' for ' + repo.name
      })
      return jsonResponse({ ok: true, value: { dir: repo.dir, pref, repos: saved.repos } })
    })
  })

  // Read-only local ↔ remote links: current local branch → matching PRs → closing issues.
  routes.push({
    path: `${PREFIX}/local/links`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const dir = url.searchParams.get('dir') || ''
      const repo = await findRepo(ctx, config, dir)
      if (!repo) throw new PlatformError('not_found', 'repository is not in the configured local scan')
      const base: Record<string, any> = {
        dir: repo.dir,
        name: repo.name,
        platform: repo.platform,
        slug: repo.slug,
        branch: repo.branch,
        supported: false,
        pulls: [],
        issues: [],
        candidateIssueNumbers: [],
        errors: []
      }
      if (!repo.platform || !repo.slug) {
        return jsonResponse({
          ok: true,
          value: { ...base, errors: [{ code: 'no-remote', message: 'this repository has no supported platform origin remote' }] }
        })
      }
      if (!repo.branch || repo.branch === '(no branch)' || repo.branch === '(detached HEAD)') {
        return jsonResponse({
          ok: true,
          value: { ...base, errors: [{ code: 'no-branch', message: 'the local repository is on a detached HEAD or has no branch' }] }
        })
      }
      const reg = await registry()
      let adapter: any = null
      try {
        adapter = reg.byPlatform(repo.platform)
      } catch {
        return jsonResponse({
          ok: true,
          value: { ...base, errors: [{ code: 'unauthorized', message: repo.platform + ' is not connected' }] }
        })
      }
      const [owner] = String(repo.slug).split('/')
      const ref = splitProject(repo.platform, repo.slug)
      const errors: any[] = []
      try {
        const head = repo.platform === 'github' ? owner + ':' + repo.branch : repo.branch
        const listed = await adapter.listPulls(ref, { state: 'all', limit: 50, head })
        const pulls = matchPulls(listed.items ?? [], repo.branch)
        const candidateIssueNumbers = linkCandidateIssueNumbers(repo.branch, pulls).slice(0, 6)
        const issues: any[] = []
        for (const number of candidateIssueNumbers) {
          try {
            const issue = await adapter.getIssue(ref, number)
            issues.push(issue)
          } catch (error: any) {
            // A number in a branch name is only a hint: 404 means there is no such issue.
            if (error?.code !== 'not_found')
              errors.push({ code: String(error?.code ?? 'unavailable'), number, message: String(error?.message ?? error).slice(0, 300) })
          }
        }
        return jsonResponse({
          ok: true,
          value: buildBranchLinks({ ...base, supported: true, pulls, issues, candidateIssueNumbers, errors })
        })
      } catch (error: any) {
        errors.push({ code: String(error?.code ?? 'unavailable'), message: String(error?.message ?? error).slice(0, 300) })
        return jsonResponse({
          ok: true,
          value: buildBranchLinks({ ...base, supported: true, pulls: [], issues: [], candidateIssueNumbers: [], errors })
        })
      }
    })
  })
}
