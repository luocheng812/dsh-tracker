/** HTTP routes for the Project tracker Host plugin. Every route needs the DSH login (owner-authenticated). */
import { CAPABILITY_MATRIX } from './platforms/registry.js'
import { PlatformError } from './platforms/errors.js'
import { readAudit } from './governance.js'
import { createWriteGateway } from './writegateway.js'
import { buildRegistry, defaultLoadAccounts, policyOf } from './tracker.js'
import { describeSettings, saveSettings } from './settings.js'
import { findRepo, readRepoDetail, scanRepos } from './localgit.js'
import { applyAttention, withAttention, attentionPolicy } from './attention.js'
import { registerTicketRoutes } from './ticket-routes.js'
import { registerFlowRoutes } from './flow-routes.js'
import { buildInbox } from './inbox.js'
import { buildBranchLinks, linkCandidateIssueNumbers, matchPulls } from './links.js'
import { collectChanges, markLastSeen, readLastSeen } from './lastseen.js'
import { collectMilestoneSummary } from './milestone-summary.js'
import { collectDigest } from './digest.js'
import { readLocalPrefs, updatePref, validatePrefPatch, writeLocalPrefs } from './localprefs.js'

const PREFIX = '/api/dsh-tracker'

function jsonResponse(body, status = 200) {
  return Response.json(body, { status, headers: { 'cache-control': 'no-store' } })
}

function fail(error) {
  const code = error?.code ?? 'unavailable'
  return jsonResponse(
    { ok: false, error: { code: String(code), message: String(error?.message ?? error) } },
    error instanceof PlatformError
      ? code === 'unauthorized'
        ? 401
        : code === 'forbidden'
          ? 403
          : code === 'not_found'
            ? 404
            : code === 'conflict'
              ? 409
              : code === 'invalid'
                ? 400
                : code === 'unsupported'
                  ? 400
                  : code === 'rate_limited'
                    ? 429
                    : 502
      : 500
  )
}

/**
 * @param {object} options
 * @param {any} options.ctx
 * @param {object} [options.config]
 * @param {() => Promise<Array<object>>} [options.loadAccounts] test hook; defaults to resolveAccounts(ctx, config)
 * @param {typeof fetch} [options.fetchImpl] test hook
 * @param {string} [options.stateDir] override the audit/idempotency state directory (tests)
 */
export function createRoutes({ ctx, config = {}, loadAccounts, fetchImpl = globalThis.fetch }) {
  const policy = policyOf(config)
  const gateway = createWriteGateway({ ctx, config, policy })
  const { audit, performWrite, assertWriteAllowed, isDryRun } = gateway
  const getAccounts = loadAccounts ?? (() => defaultLoadAccounts(ctx, config))

  async function registry() {
    return buildRegistry(await getAccounts(), policy, { fetchImpl })
  }

  async function readJson(request) {
    try {
      return await request.json()
    } catch {
      throw new PlatformError('invalid', 'request body must be valid JSON')
    }
  }

  /**
   * Defense in depth for cookie-authenticated browser sessions: refuse cross-site
   * mutations even if the shared Host channel were to accept the session cookie.
   * Browsers set Sec-Fetch-Site; non-browser clients that omit it are unaffected.
   */
  function assertSameSite(request) {
    if (request.method === 'GET' || request.method === 'HEAD') return
    if (request.headers.get('sec-fetch-site') === 'cross-site') {
      throw new PlatformError('forbidden', 'cross-site write requests are not allowed')
    }
  }

  /** @param {(request: Request) => Promise<Response>} handler */
  function wrap(handler) {
    return async (request) => {
      try {
        assertSameSite(request)
        return await handler(request)
      } catch (error) {
        return fail(error)
      }
    }
  }

  const routes = []

  routes.push({
    path: `${PREFIX}/status`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async () => {
      const reg = await registry()
      const accounts = []
      for (const adapter of reg.adapters) {
        try {
          const user = await adapter.verifyAuth()
          accounts.push({ platform: adapter.platform, host: adapter.host, authenticated: true, login: user.login, name: user.name ?? null })
        } catch (error) {
          accounts.push({ platform: adapter.platform, host: adapter.host, authenticated: false, code: error?.code ?? 'unavailable', error: String(error?.message ?? error) })
        }
      }
      return jsonResponse({
        ok: true,
        value: {
          accounts,
          problems: reg.problems,
          policy: { writeEnabled: policy.writeEnabled, allowRepos: policy.allowRepos, dryRun: policy.dryRun, allowHosts: policy.allowHosts, agentWrites: policy.agentWrites },
          capabilities: CAPABILITY_MATRIX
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
      const limit = Math.max(1, Math.min(1000, Number(url.searchParams.get('limit') || 200) || 200))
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
      const items = []
      const failures = [...reg.problems]
      let hasMore = false
      for (const adapter of targets) {
        // One broken/expired platform must not hide the repositories of the other one.
        try {
          const result = await adapter.listProjects({ limit, page, search })
          items.push(...result.items)
          if (result.page?.nextPage) hasMore = true
        } catch (error) {
          failures.push({ platform: adapter.platform, code: String(error?.code ?? 'unavailable'), message: String(error?.message ?? error) })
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
      const platform = url.searchParams.get('platform')
      const project = url.searchParams.get('project')
      if (!platform || !project) throw new PlatformError('invalid', 'platform and project are required')
      const reg = await registry()
      const adapter = reg.byPlatform(platform)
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
      const { platform, project } = required(body, ['platform', 'project'])
      assertWriteAllowed(platform, project)
      if (!String(body.title ?? '').trim()) throw new PlatformError('invalid', 'title is required to create an issue')
      const adapter = (await registry()).byPlatform(platform)
      const ref = splitProject(platform, project)
      const input = { title: String(body.title).trim(), body: body.body, labels: body.labels, assignee: body.assignee, milestone: body.milestone }
      const value = await performWrite({
        action: 'issue.create',
        platform,
        project,
        body,
        plan: { action: 'issue.create', platform, project, title: input.title, labels: input.labels ?? null, assignee: input.assignee ?? null, milestone: input.milestone ?? null },
        run: () => adapter.createIssue(ref, input)
      })
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/issue/update`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const { platform, project, number } = required(body, ['platform', 'project', 'number'])
      assertWriteAllowed(platform, project)
      const patch = body.patch ?? {}
      if (patch.title !== undefined && !String(patch.title ?? '').trim()) throw new PlatformError('invalid', 'issue title cannot be empty')
      const adapter = (await registry()).byPlatform(platform)
      const id = pathId(number)
      const value = await performWrite({
        action: 'issue.update',
        platform,
        project,
        number: id,
        body,
        plan: { action: 'issue.update', platform, project, number: id, patch },
        run: () => adapter.updateIssue(splitProject(platform, project), id, patch)
      })
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/issue/comment`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const { platform, project, number } = required(body, ['platform', 'project', 'number'])
      if (!body.body) throw new PlatformError('invalid', 'comment body is required')
      assertWriteAllowed(platform, project)
      const adapter = (await registry()).byPlatform(platform)
      const id = pathId(number)
      const text = String(body.body)
      const value = await performWrite({
        action: 'issue.comment',
        platform,
        project,
        number: id,
        body,
        plan: { action: 'issue.comment', platform, project, number: id, bodyLength: text.length },
        run: () => adapter.commentOnIssue(splitProject(platform, project), id, text)
      })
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

  // Weekly / standup digest (#34): read-only GitHub Search digest for the last N days.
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

  // Cross-repo read-only milestone progress summary (#33). No writes.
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
      const { platform, project } = required(body, ['platform', 'project'])
      assertWriteAllowed(platform, project)
      if (!String(body.title ?? '').trim()) throw new PlatformError('invalid', 'title is required to create a milestone')
      const adapter = (await registry()).byPlatform(platform)
      const ref = splitProject(platform, project)
      const input = { title: String(body.title).trim(), dueOn: body.dueOn, description: body.description, state: body.state }
      const value = await performWrite({
        action: 'milestone.create',
        platform,
        project,
        body,
        plan: { action: 'milestone.create', platform, project, title: input.title, dueOn: input.dueOn ?? null },
        run: () => adapter.createMilestone(ref, input)
      })
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/milestone/update`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const { platform, project, number } = required(body, ['platform', 'project', 'number'])
      assertWriteAllowed(platform, project)
      const patch = body.patch ?? {}
      if (patch.title !== undefined && !String(patch.title ?? '').trim()) throw new PlatformError('invalid', 'milestone title cannot be empty')
      const adapter = (await registry()).byPlatform(platform)
      const id = pathId(number)
      const value = await performWrite({
        action: 'milestone.update',
        platform,
        project,
        number: id,
        body,
        plan: { action: 'milestone.update', platform, project, number: id, patch },
        run: () => adapter.updateMilestone(splitProject(platform, project), id, patch)
      })
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/milestone/delete`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const { platform, project, number } = required(body, ['platform', 'project', 'number'])
      assertWriteAllowed(platform, project)
      const adapter = (await registry()).byPlatform(platform)
      const id = pathId(number)
      const value = await performWrite({
        action: 'milestone.delete',
        platform,
        project,
        number: id,
        body,
        plan: { action: 'milestone.delete', platform, project, number: id },
        run: () => adapter.deleteMilestone(splitProject(platform, project), id).then(() => ({ deleted: true }))
      })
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
      const { platform, project } = required(body, ['platform', 'project'])
      assertWriteAllowed(platform, project)
      const { title, head, base } = required(body, ['title', 'head', 'base'])
      if (!String(title).trim() || !String(head).trim() || !String(base).trim()) {
        throw new PlatformError('invalid', 'title, head and base must be non-empty')
      }
      const adapter = (await registry()).byPlatform(platform)
      const ref = splitProject(platform, project)
      const input = { title: String(title).trim(), head: String(head).trim(), base: String(base).trim(), body: body.body, draft: body.draft === true }
      const value = await performWrite({
        action: 'pull.create',
        platform,
        project,
        body,
        plan: { action: 'pull.create', platform, project, title: input.title, head: input.head, base: input.base, draft: input.draft },
        run: () => adapter.createPull(ref, input)
      })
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
      const { platform, project, number } = required(body, ['platform', 'project', 'number'])
      if (!body.body) throw new PlatformError('invalid', 'comment body is required')
      assertWriteAllowed(platform, project)
      const adapter = (await registry()).byPlatform(platform)
      const id = pathId(number)
      const text = String(body.body)
      const value = await performWrite({
        action: 'pull.comment',
        platform,
        project,
        number: id,
        body,
        plan: { action: 'pull.comment', platform, project, number: id, bodyLength: text.length },
        run: () => adapter.commentOnPull(splitProject(platform, project), id, text)
      })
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
      if (typeof adapter.getPullChecks !== 'function') throw new PlatformError('unsupported', platform + ' does not support pull request checks')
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
      if (typeof adapter.getPullReadiness !== 'function') throw new PlatformError('unsupported', platform + ' does not provide a pull-readiness summary')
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
      if (typeof adapter.listReviewComments !== 'function') throw new PlatformError('unsupported', platform + ' does not support inline review comments')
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
      const { platform, project, number } = required(body, ['platform', 'project', 'number'])
      assertWriteAllowed(platform, project)
      const adapter = (await registry()).byPlatform(platform)
      if (typeof adapter.createReviewComment !== 'function') throw new PlatformError('unsupported', platform + ' does not support inline review comments')
      const id = pathId(number)
      const pathName = String(body.path ?? '').trim()
      if (!pathName) throw new PlatformError('invalid', 'path is required for an inline review comment')
      const text = String(body.body ?? '')
      if (!text.trim()) throw new PlatformError('invalid', 'review comment body is required')
      const isGitee = platform === 'gitee'
      const locator = isGitee ? Number(body.position) : Number(body.line)
      if (!Number.isFinite(locator) || locator < 1) {
        throw new PlatformError(
          'invalid',
          isGitee ? 'position (diff position, 1-based) is required for a Gitee inline comment' : 'line (new-file line number) is required for a GitHub inline comment'
        )
      }
      const input = {
        body: text,
        path: pathName,
        commitId: body.commitId || undefined,
        ...(isGitee ? { position: locator } : { line: locator, side: body.side === 'LEFT' ? 'LEFT' : 'RIGHT' })
      }
      const value = await performWrite({
        action: 'pull.reviewComment',
        platform,
        project,
        number: id,
        body,
        plan: { action: 'pull.reviewComment', platform, project, number: id, path: pathName, [isGitee ? 'position' : 'line']: locator },
        run: () => adapter.createReviewComment(splitProject(platform, project), id, input)
      })
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/review`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const { platform, project, number } = required(body, ['platform', 'project', 'number'])
      assertWriteAllowed(platform, project)
      const adapter = (await registry()).byPlatform(platform)
      const id = pathId(number)
      const value = await performWrite({
        action: 'pull.review',
        platform,
        project,
        number: id,
        body,
        plan: { action: 'pull.review', platform, project, number: id, verdict: body.verdict ?? null },
        run: () => adapter.submitReview(splitProject(platform, project), id, body.verdict, platform === 'github' ? (body.body ?? '') : { force: body.force === true })
      })
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/merge`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const { platform, project, number } = required(body, ['platform', 'project', 'number'])
      assertWriteAllowed(platform, project)
      const adapter = (await registry()).byPlatform(platform)
      const id = pathId(number)
      const value = await performWrite({
        action: 'pull.merge',
        platform,
        project,
        number: id,
        body,
        plan: {
          action: 'pull.merge',
          platform,
          project,
          number: id,
          method: body.method || 'merge',
          expectedHeadSha: body.expectedHeadSha ? 'present' : null,
          deleteBranch: body.deleteBranch === true
        },
        run: () =>
          adapter.mergePull(splitProject(platform, project), id, {
            method: body.method || 'merge',
            expectedHeadSha: body.expectedHeadSha,
            deleteBranch: body.deleteBranch === true,
            closeRelatedIssue: body.closeRelatedIssue === true,
            canDeleteRepo: (repo) => policy.allowRepos.length === 0 || policy.allowRepos.includes(repo)
          })
      })
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/close`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const { platform, project, number } = required(body, ['platform', 'project', 'number'])
      assertWriteAllowed(platform, project)
      const adapter = (await registry()).byPlatform(platform)
      const id = pathId(number)
      const value = await performWrite({
        action: body.reopen ? 'pull.reopen' : 'pull.close',
        platform,
        project,
        number: id,
        body,
        plan: { action: body.reopen ? 'pull.reopen' : 'pull.close', platform, project, number: id },
        run: () => (body.reopen ? adapter.reopenPull(splitProject(platform, project), id) : adapter.closePull(splitProject(platform, project), id))
      })
      return jsonResponse({ ok: true, value })
    })
  })

  routes.push({
    path: `${PREFIX}/pull/ready`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const body = await readJson(request)
      const { platform, project, number } = required(body, ['platform', 'project', 'number'])
      assertWriteAllowed(platform, project)
      const adapter = (await registry()).byPlatform(platform)
      if (typeof adapter.markPullReady !== 'function') {
        throw new PlatformError('unsupported', 'marking a draft pull request ready is not supported on ' + platform, { platform })
      }
      const id = pathId(number)
      const value = await performWrite({
        action: 'pull.ready',
        platform,
        project,
        number: id,
        body,
        plan: { action: 'pull.ready', platform, project, number: id },
        run: () => adapter.markPullReady(splitProject(platform, project), id)
      })
      return jsonResponse({ ok: true, value })
    })
  })

  // Cross-repo read-only inbox (#26): assigned to me / review requested / my PR CI failing.
  // Only adapters that declare `capabilities.inbox.list` are asked; others are reported as
  // unsupported in `errors` without inventing entries. Never writes.
  routes.push({
    path: `${PREFIX}/inbox`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const limit = positiveInt(url.searchParams.get('limit'), 'limit', { fallback: 20, min: 1, max: 100 })
      const reg = await registry()
      const items = []
      const errors = [...reg.problems]
      for (const adapter of reg.adapters) {
        if (typeof adapter.listInbox !== 'function') {
          errors.push({ platform: adapter.platform, bucket: 'all', code: 'unsupported', message: adapter.platform + ' does not provide a cross-repo inbox' })
          continue
        }
        try {
          const result = await adapter.listInbox({ limit })
          for (const bucket of Object.keys(result.pages ?? {})) items.push(...(result.pages[bucket] ?? []))
          for (const error of result.errors ?? []) errors.push({ platform: adapter.platform, ...error })
        } catch (error) {
          errors.push({ platform: adapter.platform, bucket: 'all', code: String(error?.code ?? 'unavailable'), message: String(error?.message ?? error).slice(0, 300) })
        }
      }
      return jsonResponse({ ok: true, value: buildInbox({ items, errors }) })
    })
  })

  // "What changed since I last looked" (#31): a local-state cursor store (stateDir/lastSeen.json),
  // never a remote write. GET only reads; POST /changes/mark advances the cursor for one platform.
  routes.push({
    path: `${PREFIX}/changes`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const limit = positiveInt(url.searchParams.get('limit'), 'limit', { fallback: 20, min: 1, max: 100 })
      const wanted = url.searchParams.get('platform') ? String(url.searchParams.get('platform')) : ''
      if (wanted && !['github', 'gitee'].includes(wanted)) throw new PlatformError('invalid', 'platform must be github or gitee')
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
      if (!['github', 'gitee'].includes(platform)) throw new PlatformError('invalid', 'platform must be github or gitee')
      const reg = await registry()
      if (!reg.adapters.some((a) => a.platform === platform)) throw new PlatformError('invalid', platform + ' is not connected')
      const at = new Date().toISOString()
      const saved = await markLastSeen(ctx, config, { at, platforms: [platform] })
      await audit({ action: 'changes.mark', platform, project: '', outcome: 'ok', summary: 'lastSeen ' + platform + ' = ' + at })
      return jsonResponse({ ok: true, value: { platform, lastSeenAt: saved.platforms[platform], platforms: saved.platforms } })
    })
  })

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

  // Local repository preferences (#35): pin / group / ignore. Stored in stateDir only —
  // never a remote write, no write gate. GET lists prefs; POST updates one scanned repo.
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
      const patch = {}
      for (const key of ['pinned', 'group', 'ignored']) if (body[key] !== undefined) patch[key] = body[key]
      let clean
      try {
        clean = validatePrefPatch(patch)
      } catch (error) {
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

  // Read-only local ↔ remote links (#29): the current local branch → matching PRs → closing issues.
  // Called on demand from the local detail view; never writes and never scans local repos by itself.
  routes.push({
    path: `${PREFIX}/local/links`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const dir = url.searchParams.get('dir') || ''
      const repo = await findRepo(ctx, config, dir)
      if (!repo) throw new PlatformError('not_found', 'repository is not in the configured local scan')
      const base = {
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
        return jsonResponse({ ok: true, value: { ...base, errors: [{ code: 'no-remote', message: 'this repository has no GitHub/Gitee origin remote' }] } })
      }
      if (!repo.branch || repo.branch === '(no branch)' || repo.branch === '(detached HEAD)') {
        return jsonResponse({ ok: true, value: { ...base, errors: [{ code: 'no-branch', message: 'the local repository is on a detached HEAD or has no branch' }] } })
      }
      const reg = await registry()
      let adapter = null
      try {
        adapter = reg.byPlatform(repo.platform)
      } catch {
        return jsonResponse({ ok: true, value: { ...base, errors: [{ code: 'unauthorized', message: repo.platform + ' is not connected' }] } })
      }
      const [owner] = String(repo.slug).split('/')
      const ref = splitProject(repo.platform, repo.slug)
      const errors = []
      try {
        const head = repo.platform === 'github' ? owner + ':' + repo.branch : repo.branch
        const listed = await adapter.listPulls(ref, { state: 'all', limit: 50, head })
        const pulls = matchPulls(listed.items ?? [], repo.branch)
        const candidateIssueNumbers = linkCandidateIssueNumbers(repo.branch, pulls).slice(0, 6)
        const issues = []
        for (const number of candidateIssueNumbers) {
          try {
            const issue = await adapter.getIssue(ref, number)
            issues.push(issue)
          } catch (error) {
            // A number in a branch name is only a hint: 404 means there is no such issue.
            if (error?.code !== 'not_found') errors.push({ code: String(error?.code ?? 'unavailable'), number, message: String(error?.message ?? error).slice(0, 300) })
          }
        }
        return jsonResponse({ ok: true, value: buildBranchLinks({ ...base, supported: true, pulls, issues, candidateIssueNumbers, errors }) })
      } catch (error) {
        errors.push({ code: String(error?.code ?? 'unavailable'), message: String(error?.message ?? error).slice(0, 300) })
        return jsonResponse({ ok: true, value: buildBranchLinks({ ...base, supported: true, pulls: [], issues: [], candidateIssueNumbers: [], errors }) })
      }
    })
  })

  routes.push({
    path: `${PREFIX}/settings`,
    methods: ['GET', 'POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      if (request.method === 'GET') {
        return jsonResponse({ ok: true, value: await describeSettings(ctx, config) })
      }
      const body = await readJson(request)
      try {
        const value = await saveSettings(ctx, config, body)
        await audit({
          action: 'settings.update',
          platform: Array.isArray(body?.clearTokens) ? body.clearTokens.join(',') : '',
          project: '',
          outcome: 'ok',
          summary: 'changed: ' + value.changed.join(', ')
        })
        return jsonResponse({ ok: true, value })
      } catch (error) {
        await audit({
          action: 'settings.update',
          platform: '',
          project: '',
          outcome: 'error',
          code: String(error?.code ?? 'unavailable'),
          summary: String(error?.message ?? error).slice(0, 300)
        })
        throw error
      }
    })
  })

  // M2 ticket-engine routes live in their own module; see lib/ticket-routes.js
  registerTicketRoutes({ routes, ctx, config, readJson, wrap, jsonResponse, audit, PREFIX, assertWriteAllowed, isDryRun })
  registerFlowRoutes({ routes, ctx, config, readJson, wrap, jsonResponse, audit, PREFIX, assertWriteAllowed, isDryRun, registry })

  return { routes, policy, PREFIX, gateway }
}

/**
 * Issue / PR / milestone numbers are interpolated into upstream URL paths.
 * GitHub uses positive integers, Gitee issue numbers may be strings like IL00OX,
 * so allow a bounded alphanumeric id and reject slashes, dots or whitespace
 * (which would let a number walk into another repository's API path).
 */
function pathId(value, name = 'number') {
  const text = String(value ?? '').trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(text)) throw new PlatformError('invalid', `${name} must be a plain id (letters, digits, _ or -)`)
  return text
}

/** Restrict state filters to the values the adapters understand. */
function parseState(value, fallback = 'open') {
  const text = String(value ?? '') || fallback
  if (!['open', 'closed', 'all'].includes(text)) throw new PlatformError('invalid', `unsupported state filter: ${text}`)
  return text
}

/** Parse a positive integer query parameter with a bounded range; throws before any upstream call. */
function positiveInt(value, name, { fallback, min = 1, max }) {
  if (value === undefined || value === null || value === '') return fallback
  const n = Number(value)
  if (!Number.isInteger(n) || n < min || n > max) throw new PlatformError('invalid', `${name} must be an integer between ${min} and ${max}`)
  return n
}

function required(source, names) {
  const out = {}
  for (const name of names) {
    const value = typeof source.get === 'function' ? source.get(name) : source[name]
    if (value === undefined || value === null || value === '') throw new PlatformError('invalid', `${name} is required`)
    out[name] = value
  }
  return out
}

/** Gitee and GitHub project refs both use owner/repo. */
export function splitProject(platform, project) {
  const segments = String(project).split('/')
  if (segments.length !== 2) throw new PlatformError('invalid', 'project must be a plain owner/repo', { platform })
  // owner/repo are interpolated into upstream URL paths. Backslashes are treated as
  // slashes by WHATWG URL parsing, and ?/# change the path — so reject them explicitly
  // (dot-segments alone are not enough: 'a\\..\\..\\victim/repo' escapes the repo).
  // Unicode letters are allowed for Gitee repositories that use Chinese names.
  if (!segments.every((s) => /^[\p{L}\p{N}_.-]{1,100}$/u.test(s) && s !== '.' && s !== '..')) {
    throw new PlatformError('invalid', 'project must be a plain owner/repo', { platform })
  }
  const [owner, repo] = segments
  return { platform, host: platform === 'github' ? 'github.com' : 'gitee.com', path: `${owner}/${repo}`, id: `${owner}/${repo}`, owner, repo }
}

/** Register every route on the DSH connection service; returns a disposer list. */
export function installRoutes(ctx, config = {}, options = {}) {
  const connection = typeof ctx.get === 'function' ? ctx.get('connection') : ctx.connection
  if (!connection || typeof connection.fetch?.register !== 'function') return []
  const { routes } = createRoutes({ ctx, config, ...options })
  return routes.map((route) => ctx.effect(() => connection.fetch.register(route), `dsh-tracker: ${route.path}`))
}
