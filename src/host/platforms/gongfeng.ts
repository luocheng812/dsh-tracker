/** Tencent Gongfeng REST API v3 adapter. PRIVATE-TOKEN header; project path encoded as a single path segment. */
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
  Review,
  ReviewComment,
  UpdateIssuePatch,
  WriteResult
} from '../../shared/contracts.ts'
import { PlatformError } from './errors.ts'
import { createHttp } from './http.ts'
import { clampLimit, labelsOf, pageOf, toIso, userOf } from './shared.ts'
import { summarizeReadiness } from '../domain/readiness.ts'

export const CAPABILITIES: PlatformCapabilities = {
  issues: { list: true, detail: true, create: true, update: true, comment: true, comments: true },
  milestones: { list: true, create: true, update: true, delete: true },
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
    ready: false,
    checks: true,
    reviews: true,
    reviewComments: false,
    reviewComment: false,
    readiness: true
  },
  reviewVerdicts: ['approve', 'request_changes', 'deny', 'comment'],
  events: { poll: false }
}

interface Target {
  projectPath: string
  host: string
  /** Human-readable group/.../repo path for links (projectPath may be percent-encoded for API use). */
  webPath?: string
}

function hostFromApiBase(apiBase: string): string {
  try {
    return new URL(apiBase).host || 'git.woa.com'
  } catch {
    return 'git.woa.com'
  }
}

function webBase({ projectPath, host, webPath }: Target): string {
  // projectPath is URL-encoded when used as an API path segment (group%2Frepo); links must be readable.
  const readable = webPath ?? decodePath(projectPath)
  return `${host}/${readable}`
}

function decodePath(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function mapMilestone(raw: any, target: Target): Milestone {
  const { projectPath, host } = target
  const iid = Number(raw.iid ?? raw.id)
  return {
    platform: 'gongfeng',
    host,
    projectId: projectPath,
    id: String(raw.id ?? raw.iid),
    number: iid,
    title: String(raw.title ?? ''),
    description: String(raw.description ?? ''),
    state: raw.state === 'closed' ? 'closed' : 'open',
    dueOn: toIso(raw.due_date ?? raw.due_on),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    closedAt: toIso(raw.closed_at),
    openIssues: Number.isFinite(raw.open_issues) ? raw.open_issues : null,
    closedIssues: Number.isFinite(raw.closed_issues) ? raw.closed_issues : null,
    webUrl: String(raw.web_url ?? `${webBase(target)}/milestones/${iid}`)
  }
}

export function mapIssue(raw: any, target: Target): Issue {
  const { projectPath, host } = target
  const iid = Number(raw.iid ?? raw.id)
  return {
    platform: 'gongfeng',
    host,
    projectId: projectPath,
    id: String(raw.id ?? raw.iid),
    number: iid,
    title: String(raw.title ?? ''),
    body: String(raw.description ?? ''),
    state: raw.state === 'closed' ? 'closed' : 'open',
    stateReason: raw.resolve_state ?? null,
    rawState: typeof raw.state === 'string' ? raw.state : null,
    assignees: Array.isArray(raw.assignees)
      ? raw.assignees.map(userOf).filter((u: PlatformUser | null): u is PlatformUser => Boolean(u))
      : raw.assignee
        ? [userOf(raw.assignee)].filter((u: PlatformUser | null): u is PlatformUser => Boolean(u))
        : [],
    labels: labelsOf(raw.labels),
    milestone: raw.milestone
      ? {
          number: Number(raw.milestone.iid ?? raw.milestone.id),
          title: String(raw.milestone.title ?? ''),
          state: raw.milestone.state === 'closed' ? 'closed' : 'open'
        }
      : null,
    author: userOf(raw.author),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    closedAt: toIso(raw.closed_at),
    commentCount: Number.isInteger(raw.comments) ? raw.comments : null,
    webUrl: String(raw.web_url ?? `${webBase(target)}/issues/${iid}`),
    isPull: false
  }
}

export function mapPull(raw: any, target: Target): Pull {
  const { projectPath, host } = target
  const iid = Number(raw.iid ?? raw.id)
  const state: Pull['state'] = raw.state === 'merged' ? 'merged' : raw.state === 'closed' ? 'closed' : 'open'
  return {
    platform: 'gongfeng',
    host,
    projectId: projectPath,
    id: String(raw.id ?? raw.iid),
    number: iid,
    title: String(raw.title ?? ''),
    body: String(raw.description ?? ''),
    state,
    isDraft: Boolean(raw.work_in_progress ?? raw.draft ?? raw.isDraft),
    mergeable: typeof raw.mergeable === 'boolean' ? raw.mergeable : null,
    mergeableState: raw.merge_status ? String(raw.merge_status) : null,
    reviewDecision: raw.review_decision ? String(raw.review_decision) : null,
    head: {
      ref: String(raw.source_branch ?? ''),
      sha: String(raw.sha ?? raw.head_sha ?? raw.source_branch_sha ?? raw.head?.sha ?? '')
    },
    base: {
      ref: String(raw.target_branch ?? ''),
      sha: String(raw.base_sha ?? raw.target_sha ?? raw.target_branch_sha ?? raw.base?.sha ?? '')
    },
    author: userOf(raw.author),
    stats: {
      additions: Number.isFinite(raw.additions) ? raw.additions : null,
      deletions: Number.isFinite(raw.deletions) ? raw.deletions : null,
      changedFiles: Number.isFinite(raw.changed_files) ? raw.changed_files : null
    },
    mergedAt: toIso(raw.merged_at),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    webUrl: String(raw.web_url ?? `${webBase(target)}/merge_requests/${iid}`)
  }
}

export function mapComment(raw: any): Comment {
  return {
    id: String(raw.id ?? ''),
    body: String(raw.body ?? ''),
    author: userOf(raw.author),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    webUrl: String(raw.web_url ?? '')
  }
}

/** Map a Gongfeng commit status entry to the cross-platform check model. */
export function mapCommitStatus(raw: any) {
  const state = String(raw.state ?? '')
  const conclusion =
    state === 'success'
      ? 'success'
      : state === 'failure' || state === 'error'
        ? 'failure'
        : state === 'canceled' || state === 'cancelled'
          ? 'cancelled'
          : 'pending'
  return {
    id: raw.id === undefined || raw.id === null ? null : String(raw.id),
    name: String(raw.context ?? raw.name ?? ''),
    status: state === 'pending' ? 'in_progress' : 'completed',
    conclusion,
    url: String(raw.target_url ?? ''),
    app: '',
    startedAt: toIso(raw.created_at),
    completedAt: toIso(raw.updated_at),
    summary: String(raw.description ?? '').slice(0, 500),
    source: 'commit_status'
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

const REVIEW_STATES: Record<string, string> = {
  approved: 'APPROVED',
  approve: 'APPROVED',
  rejected: 'CHANGES_REQUESTED',
  reject: 'CHANGES_REQUESTED',
  denied: 'CHANGES_REQUESTED',
  denying: 'CHANGES_REQUESTED',
  deny: 'CHANGES_REQUESTED',
  require_change: 'CHANGES_REQUESTED',
  requiring_change: 'CHANGES_REQUESTED',
  change_required: 'CHANGES_REQUESTED'
}

function normalizeReviewState(raw: unknown): string {
  const state = String(raw ?? '')
  return REVIEW_STATES[state.toLowerCase()] ?? state.toUpperCase()
}

export function mapReview(raw: any): Review {
  return {
    id: String(raw.id ?? ''),
    author: userOf(raw.author),
    state: normalizeReviewState(raw.state),
    body: '',
    submittedAt: toIso(raw.updated_at ?? raw.created_at),
    webUrl: String(raw.web_url ?? '')
  }
}

export function mapReviewComment(raw: any): ReviewComment {
  return {
    id: String(raw.id ?? ''),
    body: String(raw.body ?? ''),
    author: userOf(raw.author),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    webUrl: String(raw.web_url ?? ''),
    path: String(raw.path ?? ''),
    line: null,
    side: null,
    inReplyTo: null,
    reviewId: null,
    resolved: null
  }
}

const VERDICT_EVENTS: Record<string, string> = {
  approve: 'approve',
  request_changes: 'require_change',
  require_change: 'require_change',
  deny: 'deny',
  comment: 'comment'
}

function projectFromRaw(raw: any, host: string): Project {
  const visibility = raw.visibility_level
  const priv = typeof raw.private === 'boolean' ? raw.private : visibility !== undefined ? Number(visibility) < 20 : raw.public !== true
  return {
    platform: 'gongfeng',
    host,
    id: String(raw.id ?? raw.path_with_namespace),
    path: String(raw.path_with_namespace ?? raw.name_with_namespace ?? ''),
    webUrl: String(raw.web_url ?? ''),
    defaultBranch: raw.default_branch ?? null,
    private: priv,
    description: raw.description ?? ''
  }
}

/** Rebuild one unified diff section from a Gongfeng merge request changes files[] entry. */
export function gongfengFileDiff(file: any): string {
  const oldPath = String(file.old_path || file.new_path || file.filename || '')
  const newPath = String(file.new_path || file.old_path || file.filename || '')
  const text = typeof file.diff === 'string' ? file.diff : ''
  const renamed = Boolean(file.renamed_file)
  const newFile = Boolean(file.new_file)
  const deleted = Boolean(file.deleted_file)
  const tooLarge = Boolean(file.is_too_large || file.too_large)
  const head = [`diff --git a/${oldPath} b/${newPath}`]
  if (renamed && oldPath !== newPath) head.push(`rename from ${oldPath}`, `rename to ${newPath}`)
  if (newFile) head.push('new file mode 100644')
  if (deleted) head.push('deleted file mode 100644')
  let body = text
  let marker = ''
  if (tooLarge || (!text && !newFile && !deleted && !renamed)) {
    marker = tooLarge ? 'Binary or too-large change: diff content omitted by Gongfeng' : 'No textual diff returned by Gongfeng'
  }
  if (body) {
    if (!body.endsWith('\n')) body += '\n'
    const from = newFile ? '/dev/null' : `a/${oldPath}`
    const to = deleted ? '/dev/null' : `b/${newPath}`
    body = `--- ${from}\n+++ ${to}\n` + body
  }
  if (marker) body = marker + '\n'
  return head.join('\n') + '\n' + body
}

interface RequestOptions {
  query?: Record<string, unknown>
  body?: unknown
}

export function createGongfengAdapter(
  {
    token,
    apiBase = 'https://git.woa.com/api/v3',
    fetchImpl = globalThis.fetch
  }: { token: string; apiBase?: string; fetchImpl?: typeof fetch } = { token: '' }
): PlatformAdapter {
  const platform = 'gongfeng'
  if (!token) throw new PlatformError('unauthorized', 'Gongfeng token is missing', { platform })
  const http = createHttp({ platform, fetchImpl })
  const headers: Record<string, string> = { 'PRIVATE-TOKEN': token }
  const api = (path: string) => apiBase.replace(/\/+$/, '') + path
  const host = hostFromApiBase(apiBase)

  async function request(method: string, path: string, { query = {}, body }: RequestOptions = {}): Promise<any> {
    const response = await http.request(api(path), { method, headers, query, body })
    return response.body
  }

  /** Gongfeng identifies projects by numeric id or URL-encoded path_with_namespace (slashes become %2F). */
  function projectPath(ref: ProjectRef): string {
    const id = String(ref?.id ?? '').trim()
    const path = String(ref?.path ?? '').trim()
    const raw = /^\d+$/.test(id) ? id : path || id
    if (!raw) throw new PlatformError('invalid', 'project id or path is required', { platform })
    return encodeURIComponent(raw)
  }

  /**
   * Path parameters of issue / merge_request / milestone endpoints are the globally unique numeric id,
   * while callers pass the project-scoped display number (iid). Resolve iid -> id through the list
   * endpoint's documented iid filter before touching the item.
   */
  const idCache = new Map<string, number>()
  async function resolveIidId(pid: string, kind: 'issues' | 'merge_requests' | 'milestones', iid: string | number): Promise<number> {
    const cacheKey = `${pid}:${kind}:${iid}`
    const cached = idCache.get(cacheKey)
    if (cached !== undefined) return cached
    const label = kind === 'issues' ? 'issue' : kind === 'merge_requests' ? 'merge request' : 'milestone'
    const raw = await request('GET', `/projects/${pid}/${kind}`, { query: { iid: String(iid), per_page: 100 } })
    const list: any[] = Array.isArray(raw) ? raw : []
    const found = list.find((item) => String(item?.iid) === String(iid)) ?? (list.length === 1 ? list[0] : undefined)
    if (!found || found.id === undefined || found.id === null) {
      throw new PlatformError('not_found', `${label} #${iid} was not found in project`, { platform, httpStatus: 404 })
    }
    const id = Number(found.id)
    if (idCache.size > 500) idCache.clear()
    idCache.set(cacheKey, id)
    return id
  }

  async function resolveHeadSha(pid: string, raw: any): Promise<string> {
    const direct = raw?.sha ?? raw?.head_sha ?? raw?.source_branch_sha ?? raw?.source_commit ?? raw?.head?.sha
    if (direct) return String(direct)
    const branch = String(raw?.source_branch ?? '')
    if (!branch) return ''
    try {
      const commit = await request('GET', `/projects/${pid}/repository/commits/${encodeURIComponent(branch)}`)
      return String(commit?.id ?? '')
    } catch {
      return ''
    }
  }

  async function pullBundle(ref: ProjectRef, number: string | number) {
    const pid = projectPath(ref)
    const mrId = await resolveIidId(pid, 'merge_requests', number)
    const raw = await request('GET', `/projects/${pid}/merge_request/${mrId}`)
    const sha = await resolveHeadSha(pid, raw)
    const pull = mapPull(sha ? { ...raw, sha } : raw, { projectPath: pid, host })
    return { pid, mrId, raw, pull }
  }

  async function listReviews(
    ref: ProjectRef,
    number: string | number,
    { page = 1, limit = 30 }: { page?: number; limit?: number } = {}
  ): Promise<Page<Review>> {
    const pid = projectPath(ref)
    const mrId = await resolveIidId(pid, 'merge_requests', number)
    try {
      const raw = await request('GET', `/projects/${pid}/merge_request/${mrId}/review`)
      const reviewers: any[] = Array.isArray(raw?.reviewers) ? raw.reviewers : []
      const items: Review[] = reviewers.map((reviewer) => ({
        id: String(reviewer.id ?? raw?.id ?? ''),
        author: userOf(reviewer),
        state: normalizeReviewState(reviewer.review_state ?? reviewer.state ?? ''),
        body: '',
        submittedAt: toIso(reviewer.updated_at ?? raw?.updated_at ?? raw?.created_at),
        webUrl: String(reviewer.web_url ?? raw?.web_url ?? '')
      }))
      if (items.length === 0 && raw && typeof raw === 'object' && (raw.id !== undefined || raw.state !== undefined))
        items.push(mapReview(raw))
      return pageOf(items, { page, limit })
    } catch (error) {
      if (error instanceof PlatformError && error.code === 'not_found') return pageOf([], { page, limit })
      throw error
    }
  }

  const adapter: PlatformAdapter = {
    platform,
    host,
    apiBase,
    capabilities: CAPABILITIES,

    async verifyAuth(): Promise<PlatformUser & { host?: string }> {
      const user = await request('GET', '/user')
      return { login: String(user.username ?? user.login ?? user.name ?? ''), ...(user.name ? { name: String(user.name) } : {}), host }
    },

    async listProjects({ page = 1, limit = 50, search = '' }: { page?: number; limit?: number; search?: string } = {}): Promise<
      Page<Project>
    > {
      const perPage = clampLimit(limit, 100, 50)
      const raw = await request('GET', '/projects', { query: { page, per_page: perPage, ...(search ? { search } : {}) } })
      return pageOf(
        (Array.isArray(raw) ? raw : []).map((r: any) => projectFromRaw(r, host)),
        { page, limit: perPage }
      )
    },

    async getProject(ref: ProjectRef): Promise<Project> {
      const pid = projectPath(ref)
      return projectFromRaw(await request('GET', `/projects/${pid}`), host)
    },

    async listIssues(
      ref: ProjectRef,
      {
        state = 'open',
        labels,
        milestone,
        q,
        page = 1,
        limit = 30
      }: { state?: string; labels?: string; milestone?: string; assignee?: string; q?: string; page?: number; limit?: number } = {}
    ): Promise<Page<Issue>> {
      const pid = projectPath(ref)
      const perPage = clampLimit(limit, 100)
      const query: Record<string, unknown> = { page, per_page: perPage }
      if (state && state !== 'all') query.state = state === 'open' ? 'opened' : state
      if (labels) query.labels = String(labels)
      if (milestone) query.milestone = String(milestone)
      if (q) query.search = String(q)
      const raw = await request('GET', `/projects/${pid}/issues`, { query })
      const list: any[] = Array.isArray(raw) ? raw : []
      return pageOf(
        list.map((i) => mapIssue(i, { projectPath: pid, host })),
        { page, limit: perPage, hasMore: list.length >= perPage }
      )
    },

    async getIssue(ref: ProjectRef, number: string | number): Promise<Issue> {
      const pid = projectPath(ref)
      const issueId = await resolveIidId(pid, 'issues', number)
      const raw = await request('GET', `/projects/${pid}/issues/${issueId}`)
      return mapIssue(raw, { projectPath: pid, host })
    },

    async createIssue(ref: ProjectRef, input: CreateIssueInput): Promise<Issue> {
      const pid = projectPath(ref)
      const body: Record<string, unknown> = { title: input.title, description: input.body ?? '' }
      if (input.labels?.length) body.labels = input.labels.join(',')
      const assignees = input.assignees?.length ? input.assignees : input.assignee ? [String(input.assignee)] : []
      if (assignees.length) body.assignee_ids = assignees.join(',')
      if (input.milestone !== undefined && input.milestone !== null)
        body.milestone_id = await resolveIidId(pid, 'milestones', input.milestone)
      const raw = await request('POST', `/projects/${pid}/issues`, { body })
      return mapIssue(raw, { projectPath: pid, host })
    },

    async updateIssue(ref: ProjectRef, number: string | number, patch: UpdateIssuePatch): Promise<Issue> {
      const pid = projectPath(ref)
      const issueId = await resolveIidId(pid, 'issues', number)
      const body: Record<string, unknown> = {}
      if (patch.title !== undefined) body.title = patch.title
      if (patch.body !== undefined) body.description = patch.body
      if (patch.state !== undefined) {
        if (patch.state === 'closed') body.state_event = 'close'
        else if (patch.state === 'open') body.state_event = 'reopen'
        else if (patch.state !== '') throw new PlatformError('invalid', `unknown issue state ${patch.state}`, { platform })
      }
      if (patch.labels !== undefined) body.labels = Array.isArray(patch.labels) ? patch.labels.join(',') : String(patch.labels)
      const assignees = patch.assignees?.length
        ? patch.assignees
        : patch.assignee !== undefined
          ? String(patch.assignee ?? '')
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : []
      if (assignees.length) body.assignee_ids = assignees.join(',')
      if (patch.milestone !== undefined) {
        body.milestone_id =
          patch.milestone === null || patch.milestone === '' ? null : await resolveIidId(pid, 'milestones', patch.milestone)
      }
      const raw = await request('PUT', `/projects/${pid}/issues/${issueId}`, { body })
      return mapIssue(raw, { projectPath: pid, host })
    },

    async commentOnIssue(ref: ProjectRef, number: string | number, body: string): Promise<WriteResult> {
      const pid = projectPath(ref)
      const issueId = await resolveIidId(pid, 'issues', number)
      const raw = await request('POST', `/projects/${pid}/issues/${issueId}/notes`, { body: { note: String(body) } })
      return { id: String(raw?.id ?? ''), htmlUrl: String(raw?.web_url ?? ''), createdAt: toIso(raw?.created_at) }
    },

    async listIssueComments(
      ref: ProjectRef,
      number: string | number,
      { page = 1, limit = 30 }: { page?: number; limit?: number } = {}
    ): Promise<Page<Comment>> {
      const pid = projectPath(ref)
      const issueId = await resolveIidId(pid, 'issues', number)
      const perPage = clampLimit(limit, 100)
      const raw = await request('GET', `/projects/${pid}/issues/${issueId}/notes`, { query: { page, per_page: perPage } })
      const list: any[] = Array.isArray(raw) ? raw : []
      const notes = list.filter((n) => !n?.system)
      return pageOf(notes.map(mapComment), { page, limit: perPage, hasMore: list.length >= perPage })
    },

    async listMilestones(
      ref: ProjectRef,
      { state = 'open', page = 1, limit = 100 }: { state?: string; page?: number; limit?: number } = {}
    ): Promise<Milestone[]> {
      const pid = projectPath(ref)
      const perPage = clampLimit(limit, 100)
      const query: Record<string, unknown> = { page, per_page: perPage }
      if (state && state !== 'all') query.state = state === 'open' ? 'active' : state
      const raw = await request('GET', `/projects/${pid}/milestones`, { query })
      return (Array.isArray(raw) ? raw : []).map((m: any) => mapMilestone(m, { projectPath: pid, host }))
    },

    async createMilestone(ref: ProjectRef, input: MilestoneInput): Promise<Milestone> {
      const pid = projectPath(ref)
      const body: Record<string, unknown> = { title: input.title }
      if (input.description !== undefined) body.description = input.description
      if (input.dueOn) body.due_date = input.dueOn
      const raw = await request('POST', `/projects/${pid}/milestones`, { body })
      return mapMilestone(raw, { projectPath: pid, host })
    },

    async updateMilestone(ref: ProjectRef, number: string | number, patch: MilestonePatch): Promise<Milestone> {
      const pid = projectPath(ref)
      const milestoneId = await resolveIidId(pid, 'milestones', number)
      const body: Record<string, unknown> = {}
      if (patch.title !== undefined) body.title = patch.title
      if (patch.description !== undefined) body.description = patch.description
      if (patch.dueOn !== undefined) body.due_date = patch.dueOn === '' ? null : patch.dueOn
      if (patch.state !== undefined) body.state_event = patch.state === 'open' ? 'active' : patch.state === 'closed' ? 'close' : patch.state
      const raw = await request('PUT', `/projects/${pid}/milestones/${milestoneId}`, { body })
      return mapMilestone(raw, { projectPath: pid, host })
    },

    async deleteMilestone(ref: ProjectRef, number: string | number): Promise<void> {
      const pid = projectPath(ref)
      const milestoneId = await resolveIidId(pid, 'milestones', number)
      await request('DELETE', `/projects/${pid}/milestones/${milestoneId}`)
    },

    async listPulls(
      ref: ProjectRef,
      { state = 'open', page = 1, limit = 30, head = '' }: { state?: string; page?: number; limit?: number; head?: string } = {}
    ): Promise<Page<Pull>> {
      const pid = projectPath(ref)
      const perPage = clampLimit(limit, 100)
      const query: Record<string, unknown> = { page, per_page: perPage }
      if (state && state !== 'all') query.state = state === 'open' ? 'opened' : state
      const raw = await request('GET', `/projects/${pid}/merge_requests`, { query })
      const list: any[] = Array.isArray(raw) ? raw : []
      let pulls = list.map((p) => mapPull(p, { projectPath: pid, host }))
      // Gongfeng has no head-branch filter on this endpoint: filter the fetched page locally.
      if (head) {
        const branch = String(head).replace(/^.*:/, '')
        pulls = pulls.filter((p) => p.head.ref === branch)
      }
      return pageOf(pulls, { page, limit: perPage, hasMore: list.length >= perPage })
    },

    async getPull(ref: ProjectRef, number: string | number): Promise<Pull> {
      const bundle = await pullBundle(ref, number)
      return bundle.pull
    },

    async createPull(ref: ProjectRef, input: CreatePullInput): Promise<Pull> {
      const pid = projectPath(ref)
      if (!input?.title || !input?.head || !input?.base)
        throw new PlatformError('invalid', 'title, head and base are required to create a pull request', { platform })
      const body: Record<string, unknown> = {
        title: String(input.title),
        source_branch: String(input.head),
        target_branch: String(input.base)
      }
      if (input.body !== undefined) body.description = String(input.body)
      const raw = await request('POST', `/projects/${pid}/merge_requests`, { body })
      return mapPull(raw, { projectPath: pid, host })
    },

    async getPullDiff(ref: ProjectRef, number: string | number): Promise<PullDiff> {
      const bundle = await pullBundle(ref, number)
      const changes = await request('GET', `/projects/${bundle.pid}/merge_request/${bundle.mrId}/changes`)
      const files: any[] = Array.isArray(changes?.files) ? changes.files : []
      const patch = files.map(gongfengFileDiff).join('')
      return {
        baseSha: String(changes?.base_sha ?? changes?.diff_refs?.base_sha ?? bundle.pull.base.sha ?? ''),
        headSha: String(changes?.sha ?? changes?.diff_refs?.head_sha ?? bundle.pull.head.sha ?? ''),
        patch,
        ...(changes?.truncated === true ? { truncated: true } : {})
      }
    },

    async getPullChecks(ref: ProjectRef, number: string | number): Promise<PullChecks> {
      const bundle = await pullBundle(ref, number)
      const sha = bundle.pull.head.sha
      if (!sha)
        return { sha: '', state: 'none', checks: [], requiredKnown: false, required: [], missing: [], satisfied: false, stale: false }
      let raw: any
      try {
        raw = await request('GET', `/projects/${bundle.pid}/commits/${encodeURIComponent(sha)}/status`, { query: { per_page: 100 } })
      } catch (error) {
        // Gongfeng answers 404 "commit check data not found" for commits without CI statuses
        // (including merged MRs). That means "no checks", not a missing MR.
        if (error instanceof PlatformError && error.httpStatus === 404)
          return {
            sha,
            state: 'none',
            checks: [],
            requiredKnown: false,
            required: [],
            missing: [],
            satisfied: false,
            stale: false,
            fetchedAt: new Date().toISOString()
          }
        throw error
      }
      const statuses: any[] = Array.isArray(raw?.statuses) ? raw.statuses : Array.isArray(raw) ? raw : []
      const checks = statuses.map(mapCommitStatus)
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

    async getPullReadiness(ref: ProjectRef, number: string | number): Promise<Readiness> {
      const bundle = await pullBundle(ref, number)
      const [checks, reviews] = await Promise.all([
        adapter.getPullChecks(ref, number).catch(() => null),
        listReviews(ref, number, { page: 1, limit: 100 }).catch(() => null)
      ])
      return summarizeReadiness({ pull: bundle.pull, checks, reviews, reviewComments: [] })
    },

    listReviews,

    async listReviewComments(
      ref: ProjectRef,
      number: string | number,
      _options: { page?: number; limit?: number } = {}
    ): Promise<Page<ReviewComment>> {
      void ref
      void number
      throw new PlatformError('unsupported', 'Gongfeng does not expose a documented inline review comment list API', { platform })
    },

    async createReviewComment(
      ref: ProjectRef,
      number: string | number,
      _input: { body: string; path: string; line?: number; side?: string; position?: number; commitId?: string }
    ): Promise<ReviewComment> {
      void ref
      void number
      throw new PlatformError('unsupported', 'Gongfeng does not expose a documented inline review comment API', { platform })
    },

    async commentOnPull(ref: ProjectRef, number: string | number, body: string): Promise<WriteResult> {
      const pid = projectPath(ref)
      const mrId = await resolveIidId(pid, 'merge_requests', number)
      const raw = await request('POST', `/projects/${pid}/merge_request/${mrId}/comments`, { body: { note: String(body) } })
      return { id: String(raw?.id ?? ''), htmlUrl: String(raw?.web_url ?? ''), createdAt: toIso(raw?.created_at) }
    },

    async listPullComments(
      ref: ProjectRef,
      number: string | number,
      { page = 1, limit = 30 }: { page?: number; limit?: number } = {}
    ): Promise<Page<Comment>> {
      const pid = projectPath(ref)
      const mrId = await resolveIidId(pid, 'merge_requests', number)
      const perPage = clampLimit(limit, 100)
      const raw = await request('GET', `/projects/${pid}/merge_request/${mrId}/comments`, { query: { page, per_page: perPage } })
      const list: any[] = Array.isArray(raw) ? raw : []
      const comments = list.filter((c) => !c?.system)
      return pageOf(comments.map(mapComment), { page, limit: perPage, hasMore: list.length >= perPage })
    },

    async submitReview(
      ref: ProjectRef,
      number: string | number,
      verdict: string,
      extra?: any
    ): Promise<{ id: string; state: string; htmlUrl: string }> {
      const reviewerEvent = VERDICT_EVENTS[verdict]
      if (!reviewerEvent) throw new PlatformError('invalid', `unknown review verdict ${verdict}`, { platform })
      const summary = typeof extra === 'object' && extra !== null ? String(extra.body ?? '') : String(extra ?? '')
      const bundle = await pullBundle(ref, number)
      if (bundle.pull.state !== 'open') throw new PlatformError('conflict', `pull request #${number} is not open for review`, { platform })
      const raw = await request('PUT', `/projects/${bundle.pid}/merge_request/${bundle.mrId}/reviewer/summary`, {
        body: { reviewer_event: reviewerEvent, summary }
      })
      return { id: String(raw?.id ?? `${number}:${verdict}`), state: String(raw?.state ?? ''), htmlUrl: String(raw?.web_url ?? '') }
    },

    async mergePull(
      ref: ProjectRef,
      number: string | number,
      {
        method = 'merge',
        expectedHeadSha,
        deleteBranch = false
      }: {
        method?: string
        expectedHeadSha: string
        deleteBranch?: boolean
        canDeleteRepo?: ((project: string) => boolean) | null
        closeRelatedIssue?: boolean
      }
    ): Promise<{ merged: boolean; sha: string; message: string; branchDeleted?: boolean | null; warning?: string }> {
      if (method !== 'merge')
        throw new PlatformError('unsupported', `Gongfeng only supports the merge merge method, not ${method}`, { platform })
      if (!expectedHeadSha) throw new PlatformError('invalid', 'expectedHeadSha is required to merge safely', { platform })
      const bundle = await pullBundle(ref, number)
      if (bundle.pull.state !== 'open')
        throw new PlatformError('conflict', `pull request #${number} is not open and cannot be merged`, { platform })
      // Fail closed when the head sha cannot be resolved: never merge blind.
      const headSha = bundle.pull.head.sha
      if (!headSha)
        throw new PlatformError('conflict', 'Gongfeng did not report the pull request head sha; merge was not attempted', { platform })
      if (headSha !== expectedHeadSha)
        throw new PlatformError('conflict', 'the pull request head moved; reload and review again', { platform })
      const raw = await request('PUT', `/projects/${bundle.pid}/merge_request/${bundle.mrId}/merge`)
      const merged = raw?.state === 'merged' || raw?.merged === true
      const result: { merged: boolean; sha: string; message: string; branchDeleted?: boolean | null; warning?: string } = {
        merged,
        sha: String(raw?.merge_commit_sha ?? raw?.sha ?? ''),
        message: String(raw?.message ?? '')
      }
      if (!merged) return result
      if (deleteBranch) {
        return {
          ...result,
          branchDeleted: null,
          warning: `Merged, but Gongfeng does not delete source branches through this API; delete ${bundle.pull.head.ref || 'the source branch'} manually`
        }
      }
      return { ...result, branchDeleted: false }
    },

    async closePull(ref: ProjectRef, number: string | number): Promise<Pull> {
      const bundle = await pullBundle(ref, number)
      if (bundle.pull.state !== 'open')
        throw new PlatformError('conflict', `pull request #${number} is not open and cannot be closed`, { platform })
      const raw = await request('PUT', `/projects/${bundle.pid}/merge_request/${bundle.mrId}`, { body: { state_event: 'close' } })
      const pull = mapPull(raw, { projectPath: bundle.pid, host })
      if (!pull.head.sha && bundle.pull.head.sha) pull.head.sha = bundle.pull.head.sha
      return pull
    },

    async reopenPull(ref: ProjectRef, number: string | number): Promise<Pull> {
      const bundle = await pullBundle(ref, number)
      if (bundle.pull.state !== 'closed')
        throw new PlatformError('conflict', 'only a closed, unmerged pull request can be reopened', { platform })
      const raw = await request('PUT', `/projects/${bundle.pid}/merge_request/${bundle.mrId}`, { body: { state_event: 'reopen' } })
      const pull = mapPull(raw, { projectPath: bundle.pid, host })
      if (!pull.head.sha && bundle.pull.head.sha) pull.head.sha = bundle.pull.head.sha
      return pull
    }
  }

  return adapter
}
