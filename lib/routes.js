/** HTTP routes for the Project hub Host plugin. Every route needs the DSH login (owner-authenticated). */
import { resolveAccountsWithCli } from './config.js'
import { CAPABILITY_MATRIX, createRegistry } from './platforms/registry.js'
import { PlatformError } from './platforms/errors.js'

const PREFIX = '/api/dsh-project-hub'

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
 */
export function createRoutes({ ctx, config = {}, loadAccounts, fetchImpl = globalThis.fetch }) {
  const policy = {
    writeEnabled: config.writeEnabled === true,
    allowRepos: Array.isArray(config.allowRepos) ? config.allowRepos.map(String) : []
  }
  const getAccounts = loadAccounts ?? (() => resolveAccountsWithCli(ctx, config))

  async function registry() {
    const accounts = await getAccounts()
    return createRegistry(accounts, { fetchImpl })
  }

  function assertWriteAllowed(platform, project) {
    if (!policy.writeEnabled) throw new PlatformError('forbidden', 'writes are disabled: set writeEnabled=true in the plugin config', { platform })
    if (policy.allowRepos.length > 0 && !policy.allowRepos.includes(project)) {
      throw new PlatformError('forbidden', `project ${project} is not in allowRepos`, { platform })
    }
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
        value: { accounts, problems: reg.problems, policy: { writeEnabled: policy.writeEnabled, allowRepos: policy.allowRepos }, capabilities: CAPABILITY_MATRIX }
      })
    })
  })

  routes.push({
    path: `${PREFIX}/projects`,
    methods: ['GET'],
    requestBody: 'buffered',
    fetch: wrap(async (request) => {
      const url = new URL(request.url)
      const platform = url.searchParams.get('platform') || undefined
      const limit = Number(url.searchParams.get('limit') || 60)
      const reg = await registry()
      const targets = platform ? [reg.byPlatform(platform)] : reg.adapters
      const items = []
      const failures = []
      for (const adapter of targets) {
        // One broken/expired platform must not hide the repositories of the other one.
        try {
          const page = await adapter.listProjects({ limit })
          items.push(...page.items)
        } catch (error) {
          failures.push({ platform: adapter.platform, code: String(error?.code ?? 'unavailable'), message: String(error?.message ?? error) })
        }
      }
      return jsonResponse({ ok: true, value: { items, failures } })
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
        page: Number(url.searchParams.get('page') || 1),
        limit: Number(url.searchParams.get('limit') || 30)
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
      const value = await adapter.createIssue(splitProject(platform, project), {
        title: String(body.title).trim(),
        body: body.body,
        labels: body.labels,
        assignee: body.assignee,
        milestone: body.milestone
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
      const value = await adapter.updateIssue(splitProject(platform, project), pathId(number), patch)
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
      const value = await adapter.commentOnIssue(splitProject(platform, project), pathId(number), String(body.body))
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
        page: Number(url.searchParams.get('page') || 1),
        limit: Number(url.searchParams.get('limit') || 30)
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
      const value = await adapter.createMilestone(splitProject(platform, project), {
        title: String(body.title).trim(),
        dueOn: body.dueOn,
        description: body.description,
        state: body.state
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
      const value = await adapter.updateMilestone(splitProject(platform, project), pathId(number), patch)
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
      await adapter.deleteMilestone(splitProject(platform, project), pathId(number))
      return jsonResponse({ ok: true, value: { deleted: true } })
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
        page: Number(url.searchParams.get('page') || 1),
        limit: Number(url.searchParams.get('limit') || 30)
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
      const value = await adapter.createPull(splitProject(platform, project), {
        title: String(title).trim(),
        head: String(head).trim(),
        base: String(base).trim(),
        body: body.body,
        draft: body.draft === true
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
      return jsonResponse({ ok: true, value: await adapter.commentOnPull(splitProject(platform, project), pathId(number), String(body.body)) })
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
        page: Number(url.searchParams.get('page') || 1),
        limit: Number(url.searchParams.get('limit') || 30)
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
      const value = await adapter.submitReview(
        splitProject(platform, project),
        pathId(number),
        body.verdict,
        platform === 'github' ? (body.body ?? '') : { force: body.force === true }
      )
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
      const value = await adapter.mergePull(splitProject(platform, project), pathId(number), {
        method: body.method || 'merge',
        expectedHeadSha: body.expectedHeadSha,
        deleteBranch: body.deleteBranch === true,
        closeRelatedIssue: body.closeRelatedIssue === true,
        canDeleteRepo: (repo) => policy.allowRepos.length === 0 || policy.allowRepos.includes(repo)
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
      const value = body.reopen
        ? await adapter.reopenPull(splitProject(platform, project), pathId(number))
        : await adapter.closePull(splitProject(platform, project), pathId(number))
      return jsonResponse({ ok: true, value })
    })
  })

  return { routes, policy, PREFIX }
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
  return routes.map((route) => ctx.effect(() => connection.fetch.register(route), `dsh-project-hub: ${route.path}`))
}
