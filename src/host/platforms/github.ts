/** GitHub adapter (REST + GraphQL only where needed). Token is sent as a Bearer header and never logged. */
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
import { INBOX_QUERIES, mapInboxItem } from '../domain/inbox.ts'

export const CAPABILITIES = {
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
    ready: true,
    checks: true,
    reviewComments: true,
    reviews: true,
    reviewComment: true,
    readiness: true
  },
  reviewVerdicts: ['approve', 'request_changes', 'comment'],
  inbox: { list: true },
  events: { poll: false }
} as const satisfies PlatformCapabilities

interface Target {
  owner: string
  repo: string
  host: string
}

export function mapIssue(raw: any, { owner, repo, host }: Target) {
  return {
    platform: 'github',
    host,
    projectId: `${owner}/${repo}`,
    id: String(raw.number),
    number: raw.number,
    title: String(raw.title ?? ''),
    body: String(raw.body ?? ''),
    state: raw.state === 'closed' ? ('closed' as const) : ('open' as const),
    stateReason: raw.state_reason ?? null,
    assignees: Array.isArray(raw.assignees)
      ? raw.assignees.map(userOf).filter(Boolean)
      : raw.assignee
        ? [userOf(raw.assignee)].filter(Boolean)
        : [],
    labels: labelsOf(raw.labels),
    milestone: raw.milestone
      ? {
          number: raw.milestone.number,
          title: String(raw.milestone.title ?? ''),
          state: raw.milestone.state === 'closed' ? ('closed' as const) : ('open' as const)
        }
      : null,
    author: userOf(raw.user),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    closedAt: toIso(raw.closed_at),
    commentCount: Number.isInteger(raw.comments) ? raw.comments : null,
    webUrl: String(raw.html_url ?? ''),
    isPull: Boolean(raw.pull_request)
  }
}

export function mapMilestone(raw: any, { owner, repo, host }: Target): Milestone {
  return {
    platform: 'github',
    host,
    projectId: `${owner}/${repo}`,
    id: String(raw.number),
    number: raw.number,
    title: String(raw.title ?? ''),
    description: String(raw.description ?? ''),
    state: raw.state === 'closed' ? 'closed' : 'open',
    dueOn: toIso(raw.due_on),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    closedAt: toIso(raw.closed_at),
    openIssues: Number.isFinite(raw.open_issues) ? raw.open_issues : null,
    closedIssues: Number.isFinite(raw.closed_issues) ? raw.closed_issues : null,
    webUrl: raw.html_url ?? `${host}/${owner}/${repo}/milestone/${raw.number}`
  }
}

export function mapPull(raw: any, { owner, repo, host }: Target): Pull {
  return {
    platform: 'github',
    host,
    projectId: `${owner}/${repo}`,
    id: String(raw.number),
    number: raw.number,
    title: String(raw.title ?? ''),
    body: String(raw.body ?? ''),
    state: raw.merged_at || raw.merged ? 'merged' : raw.state === 'closed' ? 'closed' : 'open',
    isDraft: Boolean(raw.draft ?? raw.isDraft),
    // mergeable is null while GitHub is still computing it (202 Accepted / "unknown").
    mergeable: typeof raw.mergeable === 'boolean' ? raw.mergeable : null,
    mergeableState: raw.mergeable_state
      ? String(raw.mergeable_state)
      : raw.mergeStateStatus
        ? String(raw.mergeStateStatus).toLowerCase()
        : null,
    reviewDecision: raw.reviewDecision ? String(raw.reviewDecision) : null,
    head: { ref: String(raw.head?.ref ?? ''), sha: String(raw.head?.sha ?? '') },
    base: { ref: String(raw.base?.ref ?? ''), sha: String(raw.base?.sha ?? '') },
    author: userOf(raw.user),
    stats: {
      additions: Number.isFinite(raw.additions) ? raw.additions : null,
      deletions: Number.isFinite(raw.deletions) ? raw.deletions : null,
      changedFiles: Number.isFinite(raw.changed_files) ? raw.changed_files : null
    },
    mergedAt: toIso(raw.merged_at),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    webUrl: String(raw.html_url ?? `${host}/${owner}/${repo}/pull/${raw.number}`)
  }
}

export function mapComment(raw: any): Comment {
  return {
    id: String(raw.id ?? ''),
    body: String(raw.body ?? ''),
    author: userOf(raw.user),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    webUrl: String(raw.html_url ?? '')
  }
}

/** Map a GitHub check run to the cross-platform check model. */
export function mapCheckRun(raw: any) {
  const app = raw.app && typeof raw.app === 'object' ? String(raw.app.slug ?? raw.app.name ?? '') : ''
  return {
    id: raw.id === undefined ? null : String(raw.id),
    name: String(raw.name ?? ''),
    status: String(raw.status ?? ''),
    conclusion: raw.conclusion ? String(raw.conclusion) : null,
    url: String(raw.details_url ?? raw.html_url ?? ''),
    app,
    startedAt: toIso(raw.started_at),
    completedAt: toIso(raw.completed_at),
    summary: raw.output && typeof raw.output === 'object' ? String(raw.output.summary ?? '').slice(0, 500) : '',
    source: 'check_run'
  }
}

/** Map a legacy GitHub commit status to the same check model. */
export function mapCommitStatus(raw: any) {
  const state = String(raw.state ?? '')
  return {
    id: null,
    name: String(raw.context ?? ''),
    status: 'completed',
    conclusion: state === 'success' ? 'success' : state === 'failure' || state === 'error' ? 'failure' : 'pending',
    url: String(raw.target_url ?? ''),
    app: '',
    startedAt: toIso(raw.created_at),
    completedAt: toIso(raw.updated_at),
    summary: String(raw.description ?? '').slice(0, 500),
    source: 'status'
  }
}

/** One overall state from a list of checks: failure > pending > success > none. */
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

/** Map a GitHub inline review comment. */
export function mapReviewComment(raw: any): ReviewComment {
  return {
    id: String(raw.id ?? ''),
    body: String(raw.body ?? ''),
    author: userOf(raw.user),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    webUrl: String(raw.html_url ?? ''),
    path: String(raw.path ?? ''),
    line: Number.isFinite(raw.line) ? raw.line : Number.isFinite(raw.original_line) ? raw.original_line : null,
    side: raw.side ? String(raw.side) : null,
    inReplyTo: raw.in_reply_to_id === undefined || raw.in_reply_to_id === null ? null : String(raw.in_reply_to_id),
    reviewId: raw.pull_request_review_id === undefined || raw.pull_request_review_id === null ? null : String(raw.pull_request_review_id),
    resolved: null
  }
}

function mapReview(raw: any): Review {
  return {
    id: String(raw.id ?? ''),
    author: userOf(raw.user),
    state: String(raw.state ?? ''),
    body: String(raw.body ?? ''),
    submittedAt: toIso(raw.submitted_at),
    webUrl: String(raw.html_url ?? '')
  }
}

const MERGE_METHODS = ['merge', 'squash', 'rebase']

/** Parse `owner/repo` from a project ref. */
function parts(ref: ProjectRef): { owner: string; repo: string } {
  const [owner, repo] = String(ref.path ?? '').split('/')
  if (!owner || !repo) throw new PlatformError('invalid', 'project path must be owner/repo', { platform: 'github' })
  return { owner, repo }
}

export function createGithubAdapter(
  {
    token,
    apiBase = 'https://api.github.com',
    fetchImpl = globalThis.fetch
  }: { token: string; apiBase?: string; fetchImpl?: typeof fetch } = { token: '' }
): PlatformAdapter {
  const platform = 'github'
  if (!token) throw new PlatformError('unauthorized', 'GitHub token is missing', { platform })
  const http = createHttp({ platform, fetchImpl })
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' }
  const api = (path: string) => apiBase.replace(/\/+$/, '') + path
  const host = 'github.com'

  async function request(method: string, path: string, body?: unknown): Promise<any> {
    return (await http.request(api(path), { method, headers, body })).body
  }

  async function listIssueComments(
    ref: ProjectRef,
    number: string | number,
    { page = 1, limit = 30 }: { page?: number; limit?: number } = {}
  ): Promise<Page<Comment>> {
    const { owner, repo } = parts(ref)
    const perPage = clampLimit(limit, 100)
    const raw = await request('GET', `/repos/${owner}/${repo}/issues/${number}/comments?per_page=${perPage}&page=${page}`)
    return pageOf((raw ?? []).map(mapComment), { page, limit: perPage })
  }

  const adapter: PlatformAdapter = {
    platform,
    host,
    apiBase,
    capabilities: CAPABILITIES,

    async verifyAuth(): Promise<PlatformUser & { host?: string }> {
      const user = await request('GET', '/user')
      return { login: String(user.login ?? ''), ...(user.name ? { name: String(user.name) } : {}), host }
    },

    async listProjects({ page = 1, limit = 50, search = '' }: { page?: number; limit?: number; search?: string } = {}): Promise<
      Page<Project>
    > {
      const items = await request(
        'GET',
        `/user/repos?affiliation=owner,collaborator,organization_member&sort=updated&per_page=${clampLimit(limit, 100)}&page=${page}`
      )
      return pageOf(
        (items ?? [])
          .filter((r: any) => !search || `${r.full_name}`.toLowerCase().includes(search.toLowerCase()))
          .map((r: any) => ({
            platform,
            host,
            id: String(r.id),
            path: String(r.full_name),
            webUrl: r.html_url,
            defaultBranch: r.default_branch ?? null,
            private: Boolean(r.private),
            description: r.description ?? ''
          })),
        { page, limit }
      )
    },

    async getProject(ref: ProjectRef): Promise<Project> {
      const { owner, repo } = parts(ref)
      const r = await request('GET', `/repos/${owner}/${repo}`)
      return {
        platform,
        host,
        id: String(r.id),
        path: String(r.full_name),
        webUrl: r.html_url,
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
      const perPage = clampLimit(limit, 100)
      const text = String(q ?? '').trim()
      if (text) {
        // The REST issues list has no free-text `q` parameter; GitHub search does.
        const terms = [`repo:${owner}/${repo}`, 'is:issue']
        if (state === 'open') terms.push('is:open')
        if (state === 'closed') terms.push('is:closed')
        for (const label of String(labels ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean))
          terms.push(`label:"${label}"`)
        if (milestone) terms.push(`milestone:${milestone}`)
        if (assignee) terms.push(`assignee:${assignee}`)
        terms.push(text)
        const query = new URLSearchParams({
          q: terms.join(' '),
          per_page: String(perPage),
          page: String(page),
          sort: 'updated',
          order: 'desc'
        })
        const raw = await request('GET', `/search/issues?${query}`)
        const issues = (raw?.items ?? []).filter((i: any) => !i.pull_request).map((i: any) => mapIssue(i, { owner, repo, host }))
        return pageOf(issues, { page, limit: perPage, total: Number.isFinite(raw?.total_count) ? raw.total_count : undefined })
      }
      const query = new URLSearchParams({ state, per_page: String(perPage), page: String(page), sort: 'updated', direction: 'desc' })
      if (labels) query.set('labels', String(labels))
      if (milestone) query.set('milestone', String(milestone))
      if (assignee) query.set('assignee', String(assignee))
      const items = await request('GET', `/repos/${owner}/${repo}/issues?${query}`)
      const rawItems = items ?? []
      const issues = rawItems.filter((i: any) => !i.pull_request).map((i: any) => mapIssue(i, { owner, repo, host }))
      // The REST issues endpoint mixes in pull requests; decide the cursor from the raw page,
      // not from the filtered list, or a page containing a PR would look like the last page.
      return pageOf(issues, { page, limit: perPage, hasMore: rawItems.length >= perPage })
    },

    async getIssue(ref: ProjectRef, number: string | number): Promise<Issue> {
      const { owner, repo } = parts(ref)
      const raw = await request('GET', `/repos/${owner}/${repo}/issues/${number}`)
      if (raw.pull_request) throw new PlatformError('not_found', `#${number} is a pull request, not an issue`, { platform })
      return mapIssue(raw, { owner, repo, host })
    },

    async createIssue(ref: ProjectRef, input: CreateIssueInput): Promise<Issue> {
      const { owner, repo } = parts(ref)
      const body: Record<string, unknown> = { title: input.title, body: input.body ?? '' }
      if (input.labels?.length) body.labels = input.labels
      if (input.assignees?.length) body.assignees = input.assignees
      else if (input.assignee) body.assignees = [String(input.assignee)]
      if (input.milestone !== undefined && input.milestone !== null) body.milestone = Number(input.milestone)
      return mapIssue(await request('POST', `/repos/${owner}/${repo}/issues`, body), { owner, repo, host })
    },

    async updateIssue(ref: ProjectRef, number: string | number, patch: UpdateIssuePatch): Promise<Issue> {
      const { owner, repo } = parts(ref)
      const body: Record<string, unknown> = {}
      for (const key of ['title', 'body', 'state', 'state_reason', 'labels', 'assignees', 'milestone'] as const)
        if (patch[key] !== undefined) body[key] = patch[key]
      if (patch.labels !== undefined && !Array.isArray(patch.labels)) {
        body.labels = String(patch.labels)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      }
      if (patch.assignee !== undefined) {
        body.assignees = String(patch.assignee ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      }
      if (patch.milestone !== undefined)
        body.milestone = patch.milestone === null || patch.milestone === '' ? null : Number(patch.milestone)
      return mapIssue(await request('PATCH', `/repos/${owner}/${repo}/issues/${number}`, body), { owner, repo, host })
    },

    async commentOnIssue(ref: ProjectRef, number: string | number, body: string): Promise<WriteResult> {
      const { owner, repo } = parts(ref)
      const raw = await request('POST', `/repos/${owner}/${repo}/issues/${number}/comments`, { body })
      return { id: String(raw.id ?? ''), htmlUrl: raw.html_url ?? '', createdAt: toIso(raw.created_at) }
    },

    listIssueComments,

    async listMilestones(
      ref: ProjectRef,
      { state = 'open', page = 1, limit = 100 }: { state?: string; page?: number; limit?: number } = {}
    ): Promise<Milestone[]> {
      const { owner, repo } = parts(ref)
      const raw = await request('GET', `/repos/${owner}/${repo}/milestones?state=${state}&per_page=${clampLimit(limit, 100)}&page=${page}`)
      return (raw ?? []).map((m: any) => mapMilestone(m, { owner, repo, host }))
    },

    async createMilestone(ref: ProjectRef, input: MilestoneInput): Promise<Milestone> {
      const { owner, repo } = parts(ref)
      const body: Record<string, unknown> = { title: input.title }
      if (input.description !== undefined) body.description = input.description
      if (input.dueOn) body.due_on = input.dueOn
      if (input.state) body.state = input.state
      return mapMilestone(await request('POST', `/repos/${owner}/${repo}/milestones`, body), { owner, repo, host })
    },

    async updateMilestone(ref: ProjectRef, number: string | number, patch: MilestonePatch): Promise<Milestone> {
      const { owner, repo } = parts(ref)
      const body: Record<string, unknown> = {}
      if (patch.title !== undefined) body.title = patch.title
      if (patch.description !== undefined) body.description = patch.description
      // GitHub accepts null to clear a milestone due date; an omitted key leaves it unchanged.
      if (patch.dueOn !== undefined) body.due_on = patch.dueOn === null || patch.dueOn === '' ? null : patch.dueOn
      if (patch.state !== undefined) body.state = patch.state
      return mapMilestone(await request('PATCH', `/repos/${owner}/${repo}/milestones/${number}`, body), { owner, repo, host })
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
      const headFilter = head ? `&head=${encodeURIComponent(String(head))}` : ''
      const raw = await request(
        'GET',
        `/repos/${owner}/${repo}/pulls?state=${state}&per_page=${clampLimit(limit, 100)}&page=${page}&sort=updated&direction=desc${headFilter}`
      )
      return pageOf(
        (raw ?? []).map((p: any) => mapPull(mapGithubPullList(p), { owner, repo, host })),
        { page, limit: clampLimit(limit, 100) }
      )
    },

    async getPull(ref: ProjectRef, number: string | number): Promise<Pull> {
      const { owner, repo } = parts(ref)
      const raw = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
      const pull = mapPull(raw, { owner, repo, host })
      // reviewDecision only exists in GraphQL. Best-effort: a REST-only token keeps working,
      // and an unavailable/denied GraphQL view leaves reviewDecision null (unknown), not false.
      if (raw.node_id) {
        try {
          const query =
            'query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){pullRequest(number:$number){reviewDecision mergeable mergeStateStatus}}}'
          const result = await http.request(api('/graphql'), {
            method: 'POST',
            headers,
            body: { query, variables: { owner, name: repo, number: Number(number) } }
          })
          const body: any = result.body
          const node = body?.data?.repository?.pullRequest
          if (node && typeof node === 'object' && !body?.errors?.length) {
            if (node.reviewDecision) pull.reviewDecision = String(node.reviewDecision)
            if (typeof node.mergeable === 'boolean') pull.mergeable = node.mergeable
            if (node.mergeStateStatus) pull.mergeableState = String(node.mergeStateStatus).toLowerCase()
          }
        } catch {
          // best effort; keep REST values
        }
      }
      return pull
    },

    async createPull(ref: ProjectRef, input: CreatePullInput): Promise<Pull> {
      const { owner, repo } = parts(ref)
      if (!input?.title || !input?.head || !input?.base)
        throw new PlatformError('invalid', 'title, head and base are required to create a pull request', { platform })
      const body: Record<string, unknown> = { title: String(input.title), head: String(input.head), base: String(input.base) }
      if (input.body !== undefined) body.body = String(input.body)
      if (input.draft === true) body.draft = true
      return mapPull(await request('POST', `/repos/${owner}/${repo}/pulls`, body), { owner, repo, host })
    },

    async getPullDiff(ref: ProjectRef, number: string | number): Promise<PullDiff> {
      const { owner, repo } = parts(ref)
      const pull = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
      const response = await http.request(api(`/repos/${owner}/${repo}/pulls/${number}`), {
        headers: { ...headers, Accept: 'application/vnd.github.v3.diff' },
        rawText: true
      })
      return { baseSha: pull.base?.sha ?? '', headSha: pull.head?.sha ?? '', patch: String(response.body ?? '') }
    },

    /** CI state for a pull request: check runs on the head SHA plus legacy commit statuses. */
    async getPullChecks(ref: ProjectRef, number: string | number): Promise<PullChecks> {
      const { owner, repo } = parts(ref)
      const pull = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
      const sha = String(pull.head?.sha ?? '')
      if (!sha)
        return { sha: '', state: 'none', checks: [], requiredKnown: false, required: [], missing: [], satisfied: false, stale: false }
      const [runs, combined] = await Promise.all([
        request('GET', `/repos/${owner}/${repo}/commits/${sha}/check-runs?per_page=100`),
        request('GET', `/repos/${owner}/${repo}/commits/${sha}/status`).catch(() => null)
      ])
      const checks = [...(runs?.check_runs ?? []).map(mapCheckRun), ...(combined?.statuses ?? []).map(mapCommitStatus)]
      // Required status checks come from branch protection. Reading it needs admin/push access;
      // when unavailable we say so (`requiredKnown: false`) instead of pretending nothing is required.
      let required: { known: boolean; names: string[]; missing: string[] } = { known: false, names: [], missing: [] }
      const baseBranch = String(pull.base?.ref ?? '')
      if (baseBranch) {
        try {
          const protection = await request('GET', `/repos/${owner}/${repo}/branches/${encodeURIComponent(baseBranch)}/protection`)
          if (protection && typeof protection === 'object' && protection.required_status_checks) {
            const groups = Array.isArray(protection.required_status_checks.checks)
              ? protection.required_status_checks.checks.map((c: any) => String(c.context ?? c)).filter(Boolean)
              : []
            const contexts = Array.isArray(protection.required_status_checks.contexts)
              ? protection.required_status_checks.contexts.map(String)
              : []
            const names = [...new Set([...contexts, ...groups])]
            required = { known: true, names, missing: [] }
          }
        } catch {
          // required checks unknown; surfaced via requiredKnown: false
        }
      }
      const have = new Set(checks.map((c: { name: string }) => c.name))
      const missing = required.known ? required.names.filter((n: string) => !have.has(n)) : []
      const satisfied = checks.length > 0 && rollupChecks(checks) === 'success' && missing.length === 0
      return {
        sha,
        state: rollupChecks(checks),
        checks,
        requiredKnown: required.known,
        required: required.names,
        missing,
        satisfied,
        stale: false,
        fetchedAt: new Date().toISOString()
      }
    },

    /** Advisory merge-readiness summary: pull + checks + submitted reviews + inline comments. Read-only. */
    async getPullReadiness(ref: ProjectRef, number: string | number): Promise<Readiness> {
      const self = adapter
      const pull = await self.getPull(ref, number)
      const [checks, reviews, reviewComments] = await Promise.all([
        self.getPullChecks(ref, number).catch(() => null),
        self.listReviews ? self.listReviews(ref, number, { page: 1, limit: 100 }).catch(() => null) : Promise.resolve(null),
        self.listReviewComments ? self.listReviewComments(ref, number, { page: 1, limit: 100 }).catch(() => null) : Promise.resolve(null)
      ])
      return summarizeReadiness({ pull, checks, reviews, reviewComments })
    },

    /** Inline review comments on a pull request (GET /pulls/{n}/comments). */
    async listReviewComments(
      ref: ProjectRef,
      number: string | number,
      { page = 1, limit = 100 }: { page?: number; limit?: number } = {}
    ): Promise<Page<ReviewComment>> {
      const { owner, repo } = parts(ref)
      const perPage = clampLimit(limit, 100)
      const raw = await request('GET', `/repos/${owner}/${repo}/pulls/${number}/comments?per_page=${perPage}&page=${page}`)
      return pageOf((raw ?? []).map(mapReviewComment), { page, limit: perPage })
    },

    /** Post one inline review comment on a changed line. `line` is the file line in the head version. */
    async createReviewComment(
      ref: ProjectRef,
      number: string | number,
      input: { body: string; path: string; line?: number; side?: string; position?: number; commitId?: string }
    ): Promise<ReviewComment> {
      const { owner, repo } = parts(ref)
      const body: Record<string, unknown> = { body: String(input.body ?? '') }
      if (!String(body.body).trim()) throw new PlatformError('invalid', 'review comment body is required', { platform })
      if (!input.path) throw new PlatformError('invalid', 'path is required for an inline review comment', { platform })
      if (!Number.isFinite(Number(input.line)))
        throw new PlatformError('invalid', 'line (new-file line number) is required for an inline review comment', { platform })
      body.path = String(input.path)
      body.line = Number(input.line)
      body.side = input.side === 'LEFT' ? 'LEFT' : 'RIGHT'
      if (input.commitId) body.commit_id = String(input.commitId)
      const raw = await request('POST', `/repos/${owner}/${repo}/pulls/${number}/comments`, body)
      return mapReviewComment(raw)
    },

    /** Run one GitHub Search query for cross-repo activity (#34); returns raw items. */
    async searchIssues(query: string, { limit = 50 }: { limit?: number } = {}) {
      const perPage = clampLimit(limit, 100, 50)
      const params = new URLSearchParams({ q: String(query), per_page: String(perPage), sort: 'updated', order: 'desc' })
      const raw = await request('GET', `/search/issues?${params}`)
      return { total: Number.isFinite(raw?.total_count) ? raw.total_count : null, items: raw?.items ?? [] }
    },

    /** Cross-repo "waiting on me" inbox via GitHub Search (read-only, three queries). */
    async listInbox({ limit = 20 }: { limit?: number } = {}) {
      const perPage = clampLimit(limit, 100, 20)
      const pages: Record<string, ReturnType<typeof mapInboxItem>[]> = {}
      const errors: { bucket: string; code: string; message: string }[] = []
      for (const bucket of Object.keys(INBOX_QUERIES) as (keyof typeof INBOX_QUERIES)[]) {
        try {
          const query = new URLSearchParams({ q: INBOX_QUERIES[bucket], per_page: String(perPage), sort: 'updated', order: 'desc' })
          const raw = await request('GET', `/search/issues?${query}`)
          pages[bucket] = (raw?.items ?? []).map((item: any) => mapInboxItem(item, { bucket, platform, host }))
        } catch (error: any) {
          errors.push({ bucket, code: String(error?.code ?? 'unavailable'), message: String(error?.message ?? error).slice(0, 300) })
        }
      }
      return { pages, errors }
    },

    /** Reviews already submitted on the PR (approve / request_changes / commented). */
    async listReviews(
      ref: ProjectRef,
      number: string | number,
      { page = 1, limit = 30 }: { page?: number; limit?: number } = {}
    ): Promise<Page<Review>> {
      const { owner, repo } = parts(ref)
      const perPage = clampLimit(limit, 100)
      const raw = await request('GET', `/repos/${owner}/${repo}/pulls/${number}/reviews?per_page=${perPage}&page=${page}`)
      return pageOf((raw ?? []).map(mapReview), { page, limit: perPage })
    },

    async commentOnPull(ref: ProjectRef, number: string | number, body: string): Promise<WriteResult> {
      const { owner, repo } = parts(ref)
      const raw = await request('POST', `/repos/${owner}/${repo}/issues/${number}/comments`, { body })
      return { id: String(raw.id ?? ''), htmlUrl: raw.html_url ?? '', createdAt: toIso(raw.created_at) }
    },

    async listPullComments(
      ref: ProjectRef,
      number: string | number,
      options: { page?: number; limit?: number } = {}
    ): Promise<Page<Comment>> {
      // Conversation comments live on the issues endpoint for GitHub PRs.
      return listIssueComments(ref, number, options)
    },

    async submitReview(
      ref: ProjectRef,
      number: string | number,
      verdict: string,
      extra?: any
    ): Promise<{ id: string; state: string; htmlUrl: string }> {
      const { owner, repo } = parts(ref)
      const events: Record<string, string> = { approve: 'APPROVE', request_changes: 'REQUEST_CHANGES', comment: 'COMMENT' }
      const event = events[verdict]
      if (!event) throw new PlatformError('invalid', `unknown review verdict ${verdict}`, { platform })
      const body = typeof extra === 'object' && extra !== null ? String(extra.body ?? '') : String(extra ?? '')
      const pull = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
      if (pull.state !== 'open' || pull.merged || pull.merged_at)
        throw new PlatformError('conflict', `pull request #${number} is not open for review`, { platform })
      const raw = await request('POST', `/repos/${owner}/${repo}/pulls/${number}/reviews`, { event, ...(body ? { body } : {}) })
      return { id: String(raw.id ?? ''), state: String(raw.state ?? ''), htmlUrl: raw.html_url ?? '' }
    },

    async mergePull(
      ref: ProjectRef,
      number: string | number,
      {
        method = 'merge',
        expectedHeadSha,
        deleteBranch = false,
        canDeleteRepo = null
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
      if (pull.state !== 'open' || pull.merged || pull.merged_at)
        throw new PlatformError('conflict', `pull request #${number} is not open and cannot be merged`, { platform })
      const headSha = String(pull.head?.sha ?? '')
      if (!headSha || headSha !== expectedHeadSha)
        throw new PlatformError('conflict', 'the pull request head moved; reload and review again', { platform })
      const raw = await request('PUT', `/repos/${owner}/${repo}/pulls/${number}/merge`, { merge_method: method, sha: expectedHeadSha })
      const result: { merged: boolean; sha: string; message: string; branchDeleted?: boolean | null; warning?: string } = {
        merged: Boolean(raw.merged),
        sha: raw.sha ?? '',
        message: raw.message ?? ''
      }
      if (!result.merged) return result
      if (deleteBranch) {
        const branch = String(pull.head?.ref ?? '')
        const headRepo = String(pull.head?.repo?.full_name || `${owner}/${repo}`)
        if (!branch) {
          return { ...result, branchDeleted: false, warning: 'Merged, but the source branch name is unavailable; it was not deleted' }
        }
        // A PR can come from a fork: only delete a branch whose repository is inside the
        // configured write scope. The merge itself is still allowed for the PR's project.
        if (typeof canDeleteRepo === 'function' && !canDeleteRepo(headRepo)) {
          return {
            ...result,
            branchDeleted: false,
            warning: `Merged, but ${headRepo} is outside allowRepos, so the source branch ${branch} was not deleted`
          }
        }
        try {
          const encoded = branch.split('/').map(encodeURIComponent).join('/')
          await request('DELETE', `/repos/${headRepo}/git/refs/heads/${encoded}`)
          return { ...result, branchDeleted: true }
        } catch (error: any) {
          return {
            ...result,
            branchDeleted: false,
            warning: `Merged, but source branch ${branch} could not be deleted: ${error?.message ?? error}`
          }
        }
      }
      return result
    },

    /** Mark a draft pull request ready for review. GitHub's REST API cannot flip draft; GraphQL markPullRequestReadyForReview does. */
    async markPullReady(ref: ProjectRef, number: string | number): Promise<Pull> {
      const { owner, repo } = parts(ref)
      const pull = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
      if (pull.state !== 'open' || pull.merged || pull.merged_at)
        throw new PlatformError('conflict', `pull request #${number} is not open and cannot be marked ready`, { platform })
      if (!pull.draft) return mapPull(pull, { owner, repo, host })
      const query = 'mutation($id:ID!){markPullRequestReadyForReview(input:{pullRequestId:$id}){pullRequest{number isDraft state}}}'
      const result = await http.request(api('/graphql'), {
        method: 'POST',
        headers,
        body: { query, variables: { id: String(pull.node_id ?? '') } }
      })
      const body: any = result.body
      if (body?.errors?.length)
        throw new PlatformError('unavailable', String(body.errors[0]?.message ?? 'markPullRequestReadyForReview failed').slice(0, 300), {
          platform
        })
      const updated = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
      return mapPull(updated, { owner, repo, host })
    },

    async closePull(ref: ProjectRef, number: string | number): Promise<Pull> {
      const { owner, repo } = parts(ref)
      const pull = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
      if (pull.state !== 'open' || pull.merged || pull.merged_at)
        throw new PlatformError('conflict', `pull request #${number} is not open and cannot be closed`, { platform })
      return mapPull(await request('PATCH', `/repos/${owner}/${repo}/pulls/${number}`, { state: 'closed' }), { owner, repo, host })
    },

    async reopenPull(ref: ProjectRef, number: string | number): Promise<Pull> {
      const { owner, repo } = parts(ref)
      const pull = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
      if (pull.merged || pull.merged_at || pull.state !== 'closed')
        throw new PlatformError('conflict', 'only a closed, unmerged pull request can be reopened', { platform })
      return mapPull(await request('PATCH', `/repos/${owner}/${repo}/pulls/${number}`, { state: 'open' }), { owner, repo, host })
    }
  }

  return adapter
}

/** The list endpoint omits the draft flag on older responses; keep it when present. */
function mapGithubPullList(raw: any) {
  return { ...raw, draft: raw.draft ?? raw.isDraft }
}
