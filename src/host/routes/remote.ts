/** Remote-platform routes: status, projects, issues, milestones, pulls and cross-repo read-only summaries. */
import { PlatformError } from '../platforms/errors.ts'
import { CAPABILITY_MATRIX } from '../platforms/registry.ts'
import { buildInbox } from '../domain/inbox.ts'
import { collectChanges, markLastSeen, readLastSeen } from '../services/lastseen.ts'
import { collectMilestoneSummary } from '../domain/milestone-summary.ts'
import { collectDigest } from '../domain/digest.ts'
import { PLATFORM_IDS } from '../../shared/platforms-meta.ts'
import { PREFIX, jsonResponse, pathId, parseState, positiveInt, required, splitProject, type RouteContext } from './context.ts'
import {
  closePullAction,
  commentOnIssueAction,
  commentOnPullAction,
  createIssueAction,
  createMilestoneAction,
  createPullAction,
  createReviewCommentAction,
  deleteMilestoneAction,
  markPullReadyAction,
  mergePullAction,
  submitReviewAction,
  updateIssueAction,
  updateMilestoneAction
} from '../services/platform-actions.ts'

export function registerRemoteRoutes(r: RouteContext): void {
  const { routes, ctx, config, registry, readJson, wrap, audit } = r
  const gateway = r.gateway

  routes.push({
    path: `${PREFIX}/status`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async () => {
      const reg = await registry()
      const accounts: any[] = []
      for (const adapter of reg.adapters) {
        try {
          const user = await adapter.verifyAuth()
          accounts.push({ platform: adapter.platform, host: adapter.host, authenticated: true, login: user.login, name: user.name ?? null })
        } catch (error: any) {
          accounts.push({
            platform: adapter.platform,
            host: adapter.host,
            authenticated: false,
            code: error?.code ?? 'unavailable',
            error: String(error?.message ?? error)
          })
        }
      }
      return jsonResponse({
        ok: true,
        value: {
          accounts,
          problems: reg.problems,
          policy: {
            writeEnabled: r.policy.writeEnabled,
            allowRepos: r.policy.allowRepos,
            dryRun: r.policy.dryRun,
            allowHosts: r.policy.allowHosts,
            agentWrites: r.policy.agentWrites
          },
          capabilities: CAPABILITY_MATRIX,
          platforms: PLATFORM_IDS
        }
      })
    })
  })

  routes.push({
    path: `${PREFIX}/audit`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const limit = positiveInt(url.searchParams.get('limit'), 'limit', { fallback: 200, min: 1, max: 1000 })
      const { readAudit } = await import('../services/governance.ts')
      return jsonResponse({ ok: true, value: await readAudit(ctx, config, { limit }) })
    })
  })

  routes.push({
    path: `${PREFIX}/projects`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const platform = url.searchParams.get('platform') || undefined
      const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit') || 60) || 60))
      const page = Math.max(1, Math.floor(Number(url.searchParams.get('page') || 1) || 1))
      const search = (url.searchParams.get('q') || '').trim()
      const reg = await registry()
      const targets = platform ? [reg.byPlatform(platform)] : reg.adapters
      const items: any[] = []
      const failures: any[] = [...reg.problems]
      let hasMore = false
      for (const adapter of targets) {
        // One broken/expired platform must not hide the repositories of the other ones.
        try {
          const result = await adapter.listProjects({ limit, page, search })
          items.push(...result.items)
          if (result.page?.nextPage) hasMore = true
        } catch (error: any) {
          failures.push({
            platform: adapter.platform,
            code: String(error?.code ?? 'unavailable'),
            message: String(error?.message ?? error)
          })
        }
      }
      return jsonResponse({ ok: true, value: { items, failures, page: { number: page, nextPage: hasMore ? page + 1 : null } } })
    })
  })

  routes.push({
    path: `${PREFIX}/issues`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const { platform, project } = required(url.searchParams, ['platform', 'project'])
      const adapter = (await registry()).byPlatform(platform)
      const page = await adapter.listIssues(splitProject(platform, project), {
        state: parseState(url.searchParams.get('state')),
        labels: url.searchParams.get('labels') || undefined,
        milestone: url.searchParams.get('milestone') || undefined,
        assignee: url.searchParams.get('assignee') || undefined,
        q: url.searchParams.get('q') || undefined,
        page: positiveInt(url.searchParams.get('page'), 'page', { fallback: 1, max: 100000 }),
        limit: positiveInt(url.searchParams.get('limit'), 'limit', { fallback: 30, min: 1, max: 100 })
      })
      return jsonResponse({ ok: true, value: page })
    })
  })

  routes.push({
    path: `${PREFIX}/issue`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const { platform, project, number } = required(url.searchParams, ['platform', 'project', 'number'])
      const adapter = (await registry()).byPlatform(platform)
      return jsonResponse({ ok: true, value: await adapter.getIssue(splitProject(platform, project), pathId(number)) })
    })
  })

  routes.push({
    path: `${PREFIX}/issue/create`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const value = await createIssueAction({ registry, gateway }, body)
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/issue/update`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const value = await updateIssueAction({ registry, gateway }, body)
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/issue/comment`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const value = await commentOnIssueAction({ registry, gateway }, body)
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/issue/comments`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const { platform, project, number } = required(url.searchParams, ['platform', 'project', 'number'])
      const adapter = (await registry()).byPlatform(platform)
      const value = await adapter.listIssueComments(splitProject(platform, project), pathId(number), {
        page: positiveInt(url.searchParams.get('page'), 'page', { fallback: 1, max: 100000 }),
        limit: positiveInt(url.searchParams.get('limit'), 'limit', { fallback: 30, min: 1, max: 100 })
      })
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/milestones`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const { platform, project } = required(url.searchParams, ['platform', 'project'])
      const adapter = (await registry()).byPlatform(platform)
      const items = await adapter.listMilestones(splitProject(platform, project), { state: parseState(url.searchParams.get('state')) })
      return jsonResponse({ ok: true, value: { items } })
    })
  })

  // Weekly / standup digest: read-only search digest for the last N days.
  routes.push({
    path: `${PREFIX}/digest`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const days = positiveInt(url.searchParams.get('days'), 'days', { fallback: 7, min: 1, max: 30 })
      const reg = await registry()
      const value = await collectDigest({ adapters: reg.adapters, problems: reg.problems, days })
      return jsonResponse({ ok: true, value })
    })
  })

  // Cross-repo read-only milestone progress summary. No writes.
  routes.push({
    path: `${PREFIX}/milestones/summary`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const state = url.searchParams.get('state') || 'all'
      if (!['open', 'closed', 'all'].includes(state)) throw new PlatformError('invalid', 'state must be open, closed or all')
      const reg = await registry()
      const value = await collectMilestoneSummary({ adapters: reg.adapters, problems: reg.problems, state })
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/milestone/create`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const value = await createMilestoneAction({ registry, gateway }, body)
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/milestone/update`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const value = await updateMilestoneAction({ registry, gateway }, body)
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/milestone/delete`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const value = await deleteMilestoneAction({ registry, gateway }, body)
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/pulls`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const { platform, project } = required(url.searchParams, ['platform', 'project'])
      const adapter = (await registry()).byPlatform(platform)
      const page = await adapter.listPulls(splitProject(platform, project), {
        state: parseState(url.searchParams.get('state')),
        page: positiveInt(url.searchParams.get('page'), 'page', { fallback: 1, max: 100000 }),
        limit: positiveInt(url.searchParams.get('limit'), 'limit', { fallback: 30, min: 1, max: 100 })
      })
      return jsonResponse({ ok: true, value: page })
    })
  })

  routes.push({
    path: `${PREFIX}/pull`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const { platform, project, number } = required(url.searchParams, ['platform', 'project', 'number'])
      const adapter = (await registry()).byPlatform(platform)
      return jsonResponse({ ok: true, value: await adapter.getPull(splitProject(platform, project), pathId(number)) })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/create`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const value = await createPullAction({ registry, gateway }, body)
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/diff`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const { platform, project, number } = required(url.searchParams, ['platform', 'project', 'number'])
      const adapter = (await registry()).byPlatform(platform)
      return jsonResponse({ ok: true, value: await adapter.getPullDiff(splitProject(platform, project), pathId(number)) })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/comment`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const value = await commentOnPullAction({ registry, gateway }, body)
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/comments`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const { platform, project, number } = required(url.searchParams, ['platform', 'project', 'number'])
      const adapter = (await registry()).byPlatform(platform)
      const value = await adapter.listPullComments(splitProject(platform, project), pathId(number), {
        page: positiveInt(url.searchParams.get('page'), 'page', { fallback: 1, max: 100000 }),
        limit: positiveInt(url.searchParams.get('limit'), 'limit', { fallback: 30, min: 1, max: 100 })
      })
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/checks`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const { platform, project, number } = required(url.searchParams, ['platform', 'project', 'number'])
      const adapter = (await registry()).byPlatform(platform)
      if (typeof adapter.getPullChecks !== 'function')
        throw new PlatformError('unsupported', platform + ' does not support pull request checks')
      const ref = splitProject(platform, project)
      const id = pathId(number)
      const value = await adapter.getPullChecks(ref, id)
      // A checks result only counts for the PR head we just read; if it moved meanwhile, mark stale.
      const pull = await adapter.getPull(ref, id).catch(() => null)
      if (pull?.head?.sha && value?.sha && pull.head.sha !== value.sha) {
        value.stale = true
        value.satisfied = false
      }
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/reviews`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const { platform, project, number } = required(url.searchParams, ['platform', 'project', 'number'])
      const adapter = (await registry()).byPlatform(platform)
      if (typeof adapter.listReviews !== 'function') throw new PlatformError('unsupported', platform + ' does not expose submitted reviews')
      const value = await adapter.listReviews(splitProject(platform, project), pathId(number), {
        page: positiveInt(url.searchParams.get('page'), 'page', { fallback: 1, max: 100000 }),
        limit: positiveInt(url.searchParams.get('limit'), 'limit', { fallback: 30, min: 1, max: 100 })
      })
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/readiness`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const { platform, project, number } = required(url.searchParams, ['platform', 'project', 'number'])
      const adapter = (await registry()).byPlatform(platform)
      const ref = splitProject(platform, project)
      const id = pathId(number)
      if (typeof adapter.getPullReadiness !== 'function')
        throw new PlatformError('unsupported', platform + ' does not provide a pull-readiness summary')
      return jsonResponse({ ok: true, value: await adapter.getPullReadiness(ref, id) })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/review-comments`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const { platform, project, number } = required(url.searchParams, ['platform', 'project', 'number'])
      const adapter = (await registry()).byPlatform(platform)
      if (typeof adapter.listReviewComments !== 'function')
        throw new PlatformError('unsupported', platform + ' does not support inline review comments')
      const value = await adapter.listReviewComments(splitProject(platform, project), pathId(number), {
        page: positiveInt(url.searchParams.get('page'), 'page', { fallback: 1, max: 100000 }),
        limit: positiveInt(url.searchParams.get('limit'), 'limit', { fallback: 100, min: 1, max: 100 })
      })
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/review-comment`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const value = await createReviewCommentAction({ registry, gateway }, body)
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/review`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const value = await submitReviewAction({ registry, gateway }, body)
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/merge`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const value = await mergePullAction(
        { registry, gateway },
        body,
        (repo: string) => r.policy.allowRepos.length === 0 || r.policy.allowRepos.includes(repo)
      )
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/close`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const value = await closePullAction({ registry, gateway }, body)
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/ready`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const value = await markPullReadyAction({ registry, gateway }, body)
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/inbox`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const limit = positiveInt(url.searchParams.get('limit'), 'limit', { fallback: 20, min: 1, max: 100 })
      const reg = await registry()
      const items: any[] = []
      const errors: any[] = [...reg.problems]
      for (const adapter of reg.adapters) {
        if (typeof adapter.listInbox !== 'function') {
          errors.push({
            platform: adapter.platform,
            bucket: 'all',
            code: 'unsupported',
            message: adapter.platform + ' does not provide a cross-repo inbox'
          })
          continue
        }
        try {
          const result = await adapter.listInbox({ limit })
          for (const bucket of Object.keys(result.pages ?? {})) items.push(...(result.pages[bucket] ?? []))
          for (const error of result.errors ?? []) errors.push({ platform: adapter.platform, ...error })
        } catch (error: any) {
          errors.push({
            platform: adapter.platform,
            bucket: 'all',
            code: String(error?.code ?? 'unavailable'),
            message: String(error?.message ?? error).slice(0, 300)
          })
        }
      }
      return jsonResponse({ ok: true, value: buildInbox({ items, errors }) })
    })
  })

  // "What changed since I last looked": local-state cursor store (stateDir/lastSeen.json), never a remote write.
  routes.push({
    path: `${PREFIX}/changes`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const limit = positiveInt(url.searchParams.get('limit'), 'limit', { fallback: 20, min: 1, max: 100 })
      const wanted = url.searchParams.get('platform') ? String(url.searchParams.get('platform')) : ''
      if (wanted && !PLATFORM_IDS.includes(wanted as any))
        throw new PlatformError('invalid', 'platform must be one of: ' + PLATFORM_IDS.join(', '))
      const store = await readLastSeen(ctx, config)
      const reg = await registry()
      const value = await collectChanges({ adapters: reg.adapters, problems: reg.problems, store, limit, wanted })
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/changes/mark`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const platform = String(body?.platform ?? 'github')
      if (!PLATFORM_IDS.includes(platform as any)) throw new PlatformError('invalid', 'platform must be one of: ' + PLATFORM_IDS.join(', '))
      const reg = await registry()
      if (!reg.adapters.some((a: any) => a.platform === platform)) throw new PlatformError('invalid', platform + ' is not connected')
      const at = new Date().toISOString()
      const saved = await markLastSeen(ctx, config, { at, platforms: [platform] })
      await audit({ action: 'changes.mark', platform, project: '', outcome: 'ok', summary: 'lastSeen ' + platform + ' = ' + at })
      return jsonResponse({ ok: true, value: { platform, lastSeenAt: saved.platforms[platform], platforms: saved.platforms } })
    })
  })
}
