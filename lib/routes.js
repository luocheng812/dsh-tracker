/** HTTP routes for the Project tracker Host plugin. Every route needs the DSH login (owner-authenticated). */
import { CAPABILITY_MATRIX } from './platforms/registry.js'
import { PlatformError } from './platforms/errors.js'
import { readAudit } from './governance.js'
import { createWriteGateway } from './writegateway.js'
import { buildRegistry, defaultLoadAccounts, policyOf } from './tracker.js'
import { describeSettings, saveSettings } from './settings.js'
import { findRepo, readRepoDetail, scanRepos } from './localgit.js'
import { ticketPolicy, listTickets, getTicket, createTicket, cancelTicket, retryTicket, queueTicketRun, pollTicketRepo, pollTicketTriggers } from './tickets.js'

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
  const { audit, performWrite, assertWriteAllowed } = gateway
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
      return jsonResponse({ ok: true, value: await adapter.getPullChecks(splitProject(platform, project), pathId(number)) })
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
    path: `${PREFIX}/local`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const force = url.searchParams.get('refresh') === '1'
      const snapshot = await scanRepos(ctx, config, { force })
      return jsonResponse({ ok: true, value: snapshot })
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
      return jsonResponse({ ok: true, value: { ...repo, ...detail } })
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

  // ---- M2 ticket engine routes: triggers → queue → per-ticket worker session ----
  function assertTicketsEnabled() {
    const tickets = ticketPolicy(config)
    if (!tickets.enabled) throw new PlatformError('forbidden', 'ticket engine is disabled: set ticketsEnabled=true in the dsh-tracker config (DSH 设置 → 项目追踪 → 工单引擎)')
    return tickets
  }

  routes.push({
    path: `${PREFIX}/tickets`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const state = String(url.searchParams.get('state') ?? '')
      if (state && !['queued', 'running', 'done', 'failed', 'cancelled', 'skipped'].includes(state)) {
        throw new PlatformError('invalid', 'state must be one of: queued, running, done, failed, cancelled, skipped')
      }
      const value = await listTickets(ctx, config, { state, limit: url.searchParams.get('limit') || 100 })
      return jsonResponse({ ok: true, value: { ...value, enabled: ticketPolicy(config).enabled, policy: ticketPolicy(config) } })
    })
  })

  routes.push({
    path: `${PREFIX}/ticket`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const id = String(url.searchParams.get('id') ?? '')
      if (!id) throw new PlatformError('invalid', 'id is required')
      return jsonResponse({ ok: true, value: await getTicket(ctx, config, id) })
    })
  })

  routes.push({
    path: `${PREFIX}/ticket/create`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      const created = await createTicket(ctx, config, body)
      if (created.dryRun === true) {
        // A dry-run is a plan only: no queue record exists that a pump or worker could pick up.
        try {
          await audit({
            action: 'ticket.create',
            platform: created.plan.platform,
            project: created.plan.project,
            number: created.plan.number ?? null,
            outcome: 'dry_run',
            summary: 'ticket.create dry-run plan only'
          })
        } catch {}
        return jsonResponse({ ok: true, value: created })
      }
      const { ticket, replayed } = created
      try {
        await audit({
          action: 'ticket.create',
          platform: ticket.platform,
          project: ticket.project,
          number: ticket.number,
          outcome: 'ok',
          summary: 'ticket ' + ticket.id + ' (' + ticket.trigger + ')'
        })
      } catch {}
      return jsonResponse({ ok: true, value: { ...ticket, replayed } }, replayed ? 200 : 201)
    })
  })

  routes.push({
    path: `${PREFIX}/ticket/run`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      const id = String(body.id ?? '')
      if (!id) throw new PlatformError('invalid', 'id is required')
      const ticket = await getTicket(ctx, config, id)
      if (ticket.state !== 'queued') throw new PlatformError('conflict', 'ticket ' + id + ' is ' + ticket.state + ', not queued')
      const scheduling = queueTicketRun(ctx, config, id)
      // `scheduled` means accepted for background execution, not that the worker has started or succeeded.
      // Completion and failures are reported on the ticket itself (state / error / warning).
      return jsonResponse({ ok: true, value: { id, accepted: true, scheduled: true, alreadyScheduled: scheduling.alreadyScheduled === true } }, 202)
    })
  })

  routes.push({
    path: `${PREFIX}/ticket/cancel`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      const id = String(body.id ?? '')
      if (!id) throw new PlatformError('invalid', 'id is required')
      return jsonResponse({ ok: true, value: await cancelTicket(ctx, config, id) })
    })
  })

  routes.push({
    path: `${PREFIX}/ticket/retry`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      const id = String(body.id ?? '')
      if (!id) throw new PlatformError('invalid', 'id is required')
      return jsonResponse({ ok: true, value: await retryTicket(ctx, config, id) })
    })
  })

  routes.push({
    path: `${PREFIX}/ticket/poll`,
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      assertTicketsEnabled()
      const body = await readJson(request)
      let result
      if (body.platform && body.project) {
        result = await pollTicketRepo(ctx, config, { platform: String(body.platform), project: String(body.project) })
      } else {
        result = await pollTicketTriggers(ctx, config)
      }
      if (result.created > 0) {
        try {
          await audit({ action: 'ticket.poll', platform: '', project: '', outcome: 'ok', summary: 'enqueued ' + result.created + ' ticket(s)' })
        } catch {}
      }
      return jsonResponse({ ok: true, value: result })
    })
  })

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
