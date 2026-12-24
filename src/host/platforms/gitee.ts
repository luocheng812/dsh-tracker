/** Gitee adapter over API v5. The access_token travels as a query parameter and is stripped from every error. */
import type {
  Comment,
  CreateIssueInput,
  CreatePullInput,
  Issue,
  Milestone,
  MilestoneInput,
  MilestonePatch,
  Page,
  PlatformAdapter,
  PlatformCapabilities,
  PlatformUser,
  Project,
  ProjectRef,
  Pull,
  PullChecks,
  PullDiff,
  Readiness,
  ReviewComment,
  UpdateIssuePatch,
  WriteResult
} from '../../shared/contracts.ts'
import { PlatformError } from './errors.ts'
import { createHttp } from './http.ts'
import { clampLimit, labelsOf, pageOf, toIso, userOf } from './shared.ts'
import { summarizeReadiness } from '../domain/readiness.ts'

export const CAPABILITIES = {
  issues: { list: true, detail: true, create: true, update: true, comment: true, comments: true },
  milestones: { list: true, create: true, update: true, delete: true, dueRequired: true },
  pulls: {
    list: true,
    detail: true,
    diff: true,
    create: true,
    comment: true,
    comments: true,
    review: true,
    merge: true,
    close: true,
    reopen: true,
    checks: true,
    reviewComments: true,
    reviewComment: true,
    readiness: true
  },
  reviewVerdicts: ['force'],
  events: { poll: false }
} as const satisfies PlatformCapabilities

interface Target {
  owner: string
  repo: string
  host: string
}

function milestoneOf(raw: any) {
  if (!raw || typeof raw !== 'object') return null
  const number = Number(raw.number)
  return { number, title: String(raw.title ?? ''), state: raw.state === 'closed' ? ('closed' as const) : ('open' as const) }
}

export function mapIssue(raw: any, { owner, repo, host }: Target) {
  return {
    platform: 'gitee',
    host,
    projectId: `${owner}/${repo}`,
    id: String(raw.id ?? raw.number),
    number: raw.number ?? raw.id,
    title: String(raw.title ?? ''),
    body: String(raw.body ?? ''),
    state: raw.state === 'closed' || raw.state === 'rejected' ? ('closed' as const) : ('open' as const),
    rawState: typeof raw.state === 'string' ? raw.state : null,
    assignees: raw.assignee ? [userOf(raw.assignee)].filter((u): u is NonNullable<typeof u> => Boolean(u)) : [],
    labels: labelsOf(raw.labels),
    milestone: milestoneOf(raw.milestone),
    author: userOf(raw.user),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    closedAt: toIso(raw.finished_at),
    commentCount: Number.isInteger(raw.comments) ? raw.comments : null,
    webUrl: String(raw.html_url ?? ''),
    isPull: false
  }
}

export function mapMilestone(raw: any, { owner, repo, host }: Target): Milestone {
  return {
    platform: 'gitee',
    host,
    projectId: `${owner}/${repo}`,
    id: String(raw.number),
    number: Number(raw.number),
    title: String(raw.title ?? ''),
    description: String(raw.description ?? ''),
    state: raw.state === 'closed' ? 'closed' : 'open',
    dueOn: toIso(raw.due_on),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    closedAt: null,
    openIssues: Number.isFinite(raw.open_issues) ? raw.open_issues : null,
    closedIssues: Number.isFinite(raw.closed_issues) ? raw.closed_issues : null,
    webUrl: raw.html_url ?? `${host}/${owner}/${repo}/milestones/${raw.number}`
  }
}

export function mapPull(raw: any, { owner, repo, host }: Target): Pull {
  const head = raw.head && typeof raw.head === 'object' ? raw.head : { ref: '', sha: '' }
  const base = raw.base && typeof raw.base === 'object' ? raw.base : { ref: '', sha: '' }
  const merged = Boolean(raw.merged_at) || raw.state === 'merged'
  return {
    platform: 'gitee',
    host,
    projectId: `${owner}/${repo}`,
    id: String(raw.id ?? raw.number),
    number: Number(raw.number),
    title: String(raw.title ?? ''),
    body: String(raw.body ?? ''),
    state: merged ? 'merged' : raw.state === 'closed' ? 'closed' : 'open',
    isDraft: Boolean(raw.draft),
    mergeable: typeof raw.mergeable === 'boolean' ? raw.mergeable : null,
    mergeableState: null,
    reviewDecision: null,
    head: { ref: String(head.ref ?? ''), sha: String(head.sha ?? '') },
    base: { ref: String(base.ref ?? ''), sha: String(base.sha ?? '') },
    author: userOf(raw.user),
    stats: { additions: null, deletions: null, changedFiles: null },
    mergedAt: toIso(raw.merged_at),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    webUrl: String(raw.html_url ?? '')
  }
}

export function mapComment(raw: any) {
  return {
    id: String(raw.id ?? ''),
    body: String(raw.body ?? ''),
    author: userOf(raw.user),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    webUrl: String(raw.html_url ?? ''),
    path: raw.path ? String(raw.path) : null
  }
}

/** Gitee check runs → the shared check model used by the panel and the tool. */
export function mapCheckRun(raw: any) {
  return {
    id: raw.id === undefined ? null : String(raw.id),
    name: String(raw.name ?? ''),
    status: String(raw.status ?? ''),
    conclusion: raw.conclusion ? String(raw.conclusion) : null,
    url: String(raw.details_url ?? raw.html_url ?? ''),
    app: '',
    startedAt: toIso(raw.started_at),
    completedAt: toIso(raw.completed_at),
    summary: raw.output && typeof raw.output === 'object' ? String(raw.output.summary ?? '').slice(0, 500) : '',
    source: 'check_run'
  }
}

export function rollupChecks(checks: { conclusion: string | null; status?: string }[]) {
  if (!checks.length) return 'none'
  if (
    checks.some(
      (c) =>
        c.conclusion === 'failure' || c.conclusion === 'cancelled' || c.conclusion === 'timed_out' || c.conclusion === 'action_required'
    )
  )
    return 'failure'
  if (checks.some((c) => c.conclusion === 'pending' || c.status !== 'completed')) return 'pending'
  return 'success'
}

/** Gitee diff-line comments: `new_line` is the head-file line; `position` is the diff position. */
export function mapReviewComment(raw: any): ReviewComment {
  return {
    id: String(raw.id ?? ''),
    body: String(raw.body ?? ''),
    author: userOf(raw.user),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    webUrl: String(raw.html_url ?? ''),
    path: String(raw.path ?? ''),
    line: Number.isFinite(Number(raw.new_line)) ? Number(raw.new_line) : null,
    side: null,
    inReplyTo: raw.in_reply_to_id === undefined || raw.in_reply_to_id === null ? null : String(raw.in_reply_to_id),
    reviewId: null,
    resolved: typeof raw.resolved === 'boolean' ? raw.resolved : null,
    diffPosition: raw.position === undefined || raw.position === null ? null : Number(raw.position)
  }
}

const MERGE_METHODS = ['merge', 'squash', 'rebase']

function parts(ref: ProjectRef): { owner: string; repo: string } {
  const [owner, repo] = String(ref.path ?? '').split('/')
  if (!owner || !repo) throw new PlatformError('invalid', 'project path must be owner/repo', { platform: 'gitee' })
  return { owner, repo }
}

interface RequestOptions {
  query?: Record<string, unknown>
  body?: unknown
}

export function createGiteeAdapter(
  {
    token,
    apiBase = 'https://gitee.com/api/v5',
    fetchImpl = globalThis.fetch
  }: { token: string; apiBase?: string; fetchImpl?: typeof fetch } = { token: '' }
): PlatformAdapter {
  const platform = 'gitee'
  if (!token) throw new PlatformError('unauthorized', 'Gitee access token is missing', { platform })
  const http = createHttp({ platform, fetchImpl, redactUrl: (url: string) => url.replace(/([?&]access_token=)[^&]*/gi, '$1***') })
  const api = (path: string) => apiBase.replace(/\/+$/, '') + path
  const host = 'gitee.com'

  async function request(method: string, path: string, { query = {}, body }: RequestOptions = {}): Promise<any> {
    const response = await http.request(api(path), { method, query: { access_token: token, ...query }, body })
    return response.body
  }

  const adapter: PlatformAdapter = {
    platform,
    host,
    apiBase,
    capabilities: CAPABILITIES,

    async verifyAuth(): Promise<PlatformUser & { host?: string }> {
      const user = await request('GET', '/user')
      return { login: String(user.login ?? user.name ?? ''), ...(user.name ? { name: String(user.name) } : {}), host }
    },

    async listProjects({ page = 1, limit = 50, search = '' }: { page?: number; limit?: number; search?: string } = {}): Promise<
      Page<Project>
    > {
      const raw = await request('GET', '/user/repos', {
        query: { per_page: clampLimit(limit, 100), page, sort: 'updated', direction: 'desc', ...(search ? { q: search } : {}) }
      })
      return pageOf(
        (raw ?? []).map((r: any) => ({
          platform,
          host,
          id: String(r.id ?? r.full_name),
          path: String(r.full_name ?? r.path_with_namespace ?? ''),
          webUrl: r.html_url ?? '',
          defaultBranch: r.default_branch ?? null,
          private: Boolean(r.private),
          description: r.description ?? ''
        })),
        { page, limit: clampLimit(limit, 100) }
      )
    },

    async getProject(ref: ProjectRef): Promise<Project> {
      const { owner, repo } = parts(ref)
      const r = await request('GET', `/repos/${owner}/${repo}`)
      return {
        platform,
        host,
        id: String(r.id ?? r.full_name),
        path: String(r.full_name ?? `${owner}/${repo}`),
        webUrl: r.html_url ?? '',
        defaultBranch: r.default_branch ?? null,
        private: Boolean(r.private),
        description: r.description ?? ''
      }
    },

    async listIssues(
      ref: ProjectRef,
      {
        state = 'open',
        labels,
        milestone,
        assignee,
        q,
        page = 1,
        limit = 30
      }: { state?: string; labels?: string; milestone?: string; assignee?: string; q?: string; page?: number; limit?: number } = {}
    ): Promise<Page<Issue>> {
      const { owner, repo } = parts(ref)
      // Gitee accepts sort=created|updated (not updated_at), see its OpenAPI docs.
      const query: Record<string, unknown> = {
        state: state === 'all' ? 'all' : state,
        per_page: clampLimit(limit, 100),
        page,
        sort: 'updated',
        direction: 'desc'
      }
      if (labels) query.labels = String(labels)
      if (milestone) query.milestone = String(milestone)
      if (assignee) query.assignee = String(assignee)
      if (q) query.q = String(q)
      const raw = await request('GET', `/repos/${owner}/${repo}/issues`, { query })
      // Gitee has no total count on this endpoint; keep the cursor based on a full page.
      return pageOf(
        (raw ?? []).map((i: any) => mapIssue(i, { owner, repo, host })),
        { page, limit: clampLimit(limit, 100) }
      )
    },

    async getIssue(ref: ProjectRef, number: string | number): Promise<Issue> {
      const { owner, repo } = parts(ref)
      return mapIssue(await request('GET', `/repos/${owner}/${repo}/issues/${number}`), { owner, repo, host })
    },

    async createIssue(ref: ProjectRef, input: CreateIssueInput): Promise<Issue> {
      const { owner, repo } = parts(ref)
      // Gitee's create-issue path is /repos/{owner}/issues; repo is a body field.
      const body: Record<string, unknown> = { repo, title: input.title, body: input.body ?? '' }
      if (input.labels?.length) body.labels = Array.isArray(input.labels) ? input.labels.join(',') : String(input.labels)
      if (input.assignee) body.assignee = String(input.assignee)
      if (input.milestone !== undefined && input.milestone !== null) body.milestone = Number(input.milestone)
      return mapIssue(await request('POST', `/repos/${owner}/issues`, { body }), { owner, repo, host })
    },

    async updateIssue(ref: ProjectRef, number: string | number, patch: UpdateIssuePatch): Promise<Issue> {
      const { owner, repo } = parts(ref)
      const body: Record<string, unknown> = { repo }
      for (const key of ['title', 'body', 'state'] as const) if (patch[key] !== undefined) body[key] = patch[key]
      if (patch.labels !== undefined) body.labels = Array.isArray(patch.labels) ? patch.labels.join(',') : String(patch.labels)
      if (patch.milestone !== undefined)
        body.milestone = patch.milestone === null || patch.milestone === '' ? null : Number(patch.milestone)
      if (patch.assignee !== undefined) body.assignee = String(patch.assignee ?? '')
      return mapIssue(await request('PATCH', `/repos/${owner}/issues/${number}`, { body }), { owner, repo, host })
    },

    async commentOnIssue(ref: ProjectRef, number: string | number, body: string): Promise<WriteResult> {
      const { owner, repo } = parts(ref)
      const raw = await request('POST', `/repos/${owner}/${repo}/issues/${number}/comments`, { body: { body } })
      return { id: String(raw.id ?? ''), htmlUrl: raw.html_url ?? '', createdAt: toIso(raw.created_at) }
    },

    async listIssueComments(
      ref: ProjectRef,
      number: string | number,
      { page = 1, limit = 30 }: { page?: number; limit?: number } = {}
    ): Promise<Page<Comment>> {
      const { owner, repo } = parts(ref)
      const perPage = clampLimit(limit, 100)
      const raw = await request('GET', `/repos/${owner}/${repo}/issues/${number}/comments`, { query: { per_page: perPage, page } })
      return pageOf((raw ?? []).map(mapComment), { page, limit: perPage })
    },

    async listMilestones(
      ref: ProjectRef,
      { state = 'open', page = 1, limit = 100 }: { state?: string; page?: number; limit?: number } = {}
    ): Promise<Milestone[]> {
      const { owner, repo } = parts(ref)
      const raw = await request('GET', `/repos/${owner}/${repo}/milestones`, {
        query: { state, per_page: clampLimit(limit, 100), page, sort: 'due_on', direction: 'asc' }
      })
      return (raw ?? []).map((m: any) => mapMilestone(m, { owner, repo, host }))
    },

    async createMilestone(ref: ProjectRef, input: MilestoneInput): Promise<Milestone> {
      const { owner, repo } = parts(ref)
      if (!input.dueOn) throw new PlatformError('invalid', 'Gitee milestones require a due date (due_on)', { platform })
      const body: Record<string, unknown> = { title: input.title, due_on: input.dueOn }
      if (input.description !== undefined) body.description = input.description
      if (input.state) body.state = input.state
      return mapMilestone(await request('POST', `/repos/${owner}/${repo}/milestones`, { body }), { owner, repo, host })
    },

    async updateMilestone(ref: ProjectRef, number: string | number, patch: MilestonePatch): Promise<Milestone> {
      const { owner, repo } = parts(ref)
      const body: Record<string, unknown> = {}
      if (patch.title !== undefined) body.title = patch.title
      if (patch.description !== undefined) body.description = patch.description
      if (patch.dueOn !== undefined) body.due_on = patch.dueOn
      if (patch.state !== undefined) body.state = patch.state
      return mapMilestone(await request('PATCH', `/repos/${owner}/${repo}/milestones/${number}`, { body }), { owner, repo, host })
    },

    async deleteMilestone(ref: ProjectRef, number: string | number): Promise<void> {
      const { owner, repo } = parts(ref)
      await request('DELETE', `/repos/${owner}/${repo}/milestones/${number}`)
    },

    async listPulls(
      ref: ProjectRef,
      { state = 'open', page = 1, limit = 30, head = '' }: { state?: string; page?: number; limit?: number; head?: string } = {}
    ): Promise<Page<Pull>> {
      const { owner, repo } = parts(ref)
      const raw = await request('GET', `/repos/${owner}/${repo}/pulls`, {
        query: { state, per_page: clampLimit(limit, 100), page, sort: 'updated', direction: 'desc' }
      })
      let pulls = (raw ?? []).map((p: any) => mapPull(p, { owner, repo, host }))
      // Gitee has no head-branch filter on this endpoint: filter the fetched page locally.
      if (head) pulls = pulls.filter((p: Pull) => p.head.ref === String(head).replace(/^.*:/, ''))
      return pageOf(pulls, { page, limit: clampLimit(limit, 100) })
    },

    async getPull(ref: ProjectRef, number: string | number): Promise<Pull> {
      const { owner, repo } = parts(ref)
      return mapPull(await request('GET', `/repos/${owner}/${repo}/pulls/${number}`), { owner, repo, host })
    },

    async createPull(ref: ProjectRef, input: CreatePullInput): Promise<Pull> {
      const { owner, repo } = parts(ref)
      if (!input?.title || !input?.head || !input?.base)
        throw new PlatformError('invalid', 'title, head and base are required to create a pull request', { platform })
      const body: Record<string, unknown> = { title: String(input.title), head: String(input.head), base: String(input.base) }
      if (input.body !== undefined) body.body = String(input.body)
      if (input.draft === true) body.draft = true
      return mapPull(await request('POST', `/repos/${owner}/${repo}/pulls`, { body }), { owner, repo, host })
    },

    async getPullDiff(ref: ProjectRef, number: string | number): Promise<PullDiff> {
      const { owner, repo } = parts(ref)
      const pull = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
      // The files endpoint is the authenticated source. It returns at most 100 files
      // and no usable paging, so a full page of 100 is reported as truncated.
      const files = await request('GET', `/repos/${owner}/${repo}/pulls/${number}/files`, { query: { per_page: 100 } })
      const list = Array.isArray(files) ? files : []
      const patch = list.map(giteeFileDiff).join('')
      const truncated = list.length >= 100
      return { baseSha: pull.base?.sha ?? '', headSha: pull.head?.sha ?? '', patch, truncated }
    },

    /** Gitee check runs for the PR head commit (and PR-scoped when pull_request_id is accepted). */
    async getPullChecks(ref: ProjectRef, number: string | number): Promise<PullChecks> {
      const { owner, repo } = parts(ref)
      const pull = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
      const sha = String(pull.head?.sha ?? '')
      if (!sha)
        return { sha: '', state: 'none', checks: [], requiredKnown: false, required: [], missing: [], satisfied: false, stale: false }
      const prId = pull.id ?? pull.number
      const raw = await request('GET', `/repos/${owner}/${repo}/commits/${sha}/check-runs`, {
        query: { per_page: 100, pull_request_id: prId }
      })
      const checks = (Array.isArray(raw?.check_runs) ? raw.check_runs : Array.isArray(raw) ? raw : []).map(mapCheckRun)
      const state = rollupChecks(checks)
      return {
        sha,
        state,
        checks,
        requiredKnown: false,
        required: [],
        missing: [],
        satisfied: checks.length > 0 && state === 'success',
        stale: false,
        fetchedAt: new Date().toISOString()
      }
    },

    /** Advisory merge-readiness summary (Gitee has no submitted-review list or branch-protection read). */
    async getPullReadiness(ref: ProjectRef, number: string | number): Promise<Readiness> {
      const self = adapter
      const pull = await self.getPull(ref, number)
      const [checks, reviewComments] = await Promise.all([
        self.getPullChecks(ref, number).catch(() => null),
        self.listReviewComments ? self.listReviewComments(ref, number, { page: 1, limit: 100 }).catch(() => null) : Promise.resolve(null)
      ])
      return summarizeReadiness({ pull, checks, reviews: [], reviewComments })
    },

    /** Inline diff comments only (comment_type=diff_comment), with new_line as the head line. */
    async listReviewComments(
      ref: ProjectRef,
      number: string | number,
      { page = 1, limit = 100 }: { page?: number; limit?: number } = {}
    ): Promise<Page<ReviewComment>> {
      const { owner, repo } = parts(ref)
      const perPage = clampLimit(limit, 100)
      const raw = await request('GET', `/repos/${owner}/${repo}/pulls/${number}/comments`, {
        query: { per_page: perPage, page, comment_type: 'diff_comment' }
      })
      return pageOf((raw ?? []).map(mapReviewComment), { page, limit: perPage })
    },

    /** Post one inline comment. Gitee takes commit_id + path + position (a diff position, not a file line). */
    async createReviewComment(
      ref: ProjectRef,
      number: string | number,
      input: { body: string; path: string; line?: number; side?: string; position?: number; commitId?: string }
    ): Promise<ReviewComment> {
      const { owner, repo } = parts(ref)
      const body: Record<string, unknown> = { body: String(input.body ?? '') }
      if (!String(body.body).trim()) throw new PlatformError('invalid', 'review comment body is required', { platform })
      if (!input.path) throw new PlatformError('invalid', 'path is required for an inline review comment', { platform })
      if (!Number.isFinite(Number(input.position)))
        throw new PlatformError('invalid', 'position (diff position, 1-based) is required for a Gitee inline review comment', { platform })
      body.path = String(input.path)
      body.position = Number(input.position)
      if (input.commitId) body.commit_id = String(input.commitId)
      const raw = await request('POST', `/repos/${owner}/${repo}/pulls/${number}/comments`, { body })
      return mapReviewComment(raw)
    },

    async commentOnPull(ref: ProjectRef, number: string | number, body: string): Promise<WriteResult> {
      const { owner, repo } = parts(ref)
      const raw = await request('POST', `/repos/${owner}/${repo}/pulls/${number}/comments`, { body: { body } })
      return { id: String(raw.id ?? ''), htmlUrl: raw.html_url ?? '', createdAt: toIso(raw.created_at) }
    },

    async listPullComments(
      ref: ProjectRef,
      number: string | number,
      { page = 1, limit = 30 }: { page?: number; limit?: number } = {}
    ): Promise<Page<Comment>> {
      const { owner, repo } = parts(ref)
      const perPage = clampLimit(limit, 100)
      const raw = await request('GET', `/repos/${owner}/${repo}/pulls/${number}/comments`, { query: { per_page: perPage, page } })
      return pageOf((raw ?? []).map(mapComment), { page, limit: perPage })
    },

    async submitReview(
      ref: ProjectRef,
      number: string | number,
      verdict: string,
      extra?: any
    ): Promise<{ id: string; state: string; htmlUrl: string }> {
      const { owner, repo } = parts(ref)
      if (verdict !== 'force')
        throw new PlatformError(
          'unsupported',
          'Gitee only supports the force review operation; approve/request-changes are not available',
          { platform }
        )
      const force = typeof extra === 'object' && extra !== null ? extra.force === true : extra === true
      const pull = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
      if (pull.state !== 'open' || pull.merged_at)
        throw new PlatformError('conflict', `pull request #${number} is not open for review`, { platform })
      await request('POST', `/repos/${owner}/${repo}/pulls/${number}/review`, { query: { force: Boolean(force) } })
      return { id: `${number}:force`, state: 'FORCED', htmlUrl: '' }
    },

    async markTestPassed(ref: ProjectRef, number: string | number, { force = false }: { force?: boolean } = {}) {
      const { owner, repo } = parts(ref)
      await request('POST', `/repos/${owner}/${repo}/pulls/${number}/test`, { query: { force: Boolean(force) } })
      return { ok: true }
    },

    async mergePull(
      ref: ProjectRef,
      number: string | number,
      {
        method = 'merge',
        expectedHeadSha,
        deleteBranch = false,
        closeRelatedIssue = false
      }: {
        method?: string
        expectedHeadSha: string
        deleteBranch?: boolean
        canDeleteRepo?: ((project: string) => boolean) | null
        closeRelatedIssue?: boolean
      }
    ): Promise<{ merged: boolean; sha: string; message: string; branchDeleted?: boolean | null; warning?: string }> {
      const { owner, repo } = parts(ref)
      if (!MERGE_METHODS.includes(method)) throw new PlatformError('invalid', `unknown merge method ${method}`, { platform })
      if (!expectedHeadSha) throw new PlatformError('invalid', 'expectedHeadSha is required to merge safely', { platform })
      const pull = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
      if (pull.state !== 'open' || pull.merged_at)
        throw new PlatformError('conflict', `pull request #${number} is not open and cannot be merged`, { platform })
      // Fail closed when Gitee omits the head sha: never merge blind.
      const head = String(pull.head?.sha ?? '')
      if (!head)
        throw new PlatformError('conflict', 'Gitee did not report the pull request head sha; merge was not attempted', { platform })
      if (head !== expectedHeadSha)
        throw new PlatformError('conflict', 'the pull request head moved; reload and review again', { platform })
      const body = { merge_method: method, prune_source_branch: Boolean(deleteBranch), close_related_issue: Boolean(closeRelatedIssue) }
      const raw = await request('PUT', `/repos/${owner}/${repo}/pulls/${number}/merge`, { body })
      return { merged: true, sha: raw?.sha ?? '', message: raw?.message ?? '', branchDeleted: deleteBranch ? null : false }
    },

    async closePull(ref: ProjectRef, number: string | number): Promise<Pull> {
      const { owner, repo } = parts(ref)
      const pull = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
      if (pull.state !== 'open' || pull.merged_at)
        throw new PlatformError('conflict', `pull request #${number} is not open and cannot be closed`, { platform })
      const raw = await request('PATCH', `/repos/${owner}/${repo}/pulls/${number}`, { body: { state: 'closed' } })
      return mapPull(raw, { owner, repo, host })
    },

    async reopenPull(ref: ProjectRef, number: string | number): Promise<Pull> {
      const { owner, repo } = parts(ref)
      const pull = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
      if (pull.merged_at || pull.state !== 'closed')
        throw new PlatformError('conflict', 'only a closed, unmerged pull request can be reopened', { platform })
      const raw = await request('PATCH', `/repos/${owner}/${repo}/pulls/${number}`, { body: { state: 'open' } })
      return mapPull(raw, { owner, repo, host })
    }
  }

  return adapter
}

/** Rebuild one unified diff section from a Gitee /pulls/{n}/files entry. */
export function giteeFileDiff(file: any): string {
  const oldPath = String(file.old_path || file.filename || '')
  const newPath = String(file.new_path || file.filename || '')
  const info = file.patch && typeof file.patch === 'object' ? file.patch : {}
  const text = typeof file.patch === 'string' ? file.patch : String(info.diff ?? '')
  const renamed = Boolean(info.renamed_file || file.renamed_file)
  const newFile = Boolean(info.new_file || file.new_file)
  const deleted = Boolean(info.deleted_file || file.deleted_file)
  const tooLarge = Boolean(info.too_large || file.too_large)
  const head = [`diff --git a/${oldPath} b/${newPath}`]
  if (renamed && oldPath !== newPath) head.push(`rename from ${oldPath}`, `rename to ${newPath}`)
  if (newFile) head.push('new file mode 100644')
  if (deleted) head.push('deleted file mode 100644')
  let body = text
  let marker = ''
  if (tooLarge || (!text && !newFile && !deleted && !renamed)) {
    marker = tooLarge ? 'Binary or too-large change: diff content omitted by Gitee' : 'No textual diff returned by Gitee'
  }
  // Emit the standard ---/+++ file headers before hunks so the rebuilt section is
  // a unified diff that tools can recognise (Gitee's patch.diff starts at @@).
  if (body) {
    if (!body.endsWith('\n')) body += '\n'
    const from = newFile ? '/dev/null' : `a/${oldPath}`
    const to = deleted ? '/dev/null' : `b/${newPath}`
    body = `--- ${from}\n+++ ${to}\n` + body
  }
  if (marker) body = marker + '\n'
  return head.join('\n') + '\n' + body
}
