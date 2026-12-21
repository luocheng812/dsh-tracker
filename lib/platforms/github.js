/** GitHub adapter (REST + GraphQL only where needed). Token is sent as a Bearer header and never logged. */
import { PlatformError } from './errors.js'
import { createHttp } from './http.js'
import { clampLimit, labelsOf, pageOf, toIso, userOf } from './shared.js'

const CAPABILITIES = {
  issues: { list: true, create: true, update: true, comment: true },
  milestones: { list: true, create: true, update: true, delete: true },
  pulls: { list: true, detail: true, diff: true, create: true, comment: true, review: true, merge: true, close: true, checks: false },
  reviewVerdicts: ['approve', 'request_changes', 'comment'],
  events: { poll: false }
}

export function mapIssue(raw, { owner, repo, host }) {
  return {
    platform: 'github',
    host,
    projectId: `${owner}/${repo}`,
    id: String(raw.number),
    number: raw.number,
    title: String(raw.title ?? ''),
    body: String(raw.body ?? ''),
    state: raw.state === 'closed' ? 'closed' : 'open',
    stateReason: raw.state_reason ?? null,
    assignees: Array.isArray(raw.assignees) ? raw.assignees.map(userOf).filter(Boolean) : raw.assignee ? [userOf(raw.assignee)].filter(Boolean) : [],
    labels: labelsOf(raw.labels),
    milestone: raw.milestone ? { number: raw.milestone.number, title: String(raw.milestone.title ?? ''), state: raw.milestone.state === 'closed' ? 'closed' : 'open' } : null,
    author: userOf(raw.user),
    createdAt: toIso(raw.created_at),
    updatedAt: toIso(raw.updated_at),
    closedAt: toIso(raw.closed_at),
    commentCount: Number.isInteger(raw.comments) ? raw.comments : null,
    webUrl: String(raw.html_url ?? ''),
    isPull: Boolean(raw.pull_request)
  }
}

export function mapMilestone(raw, { owner, repo, host }) {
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

export function mapPull(raw, { owner, repo, host }) {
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

/** Parse `owner/repo` from a project ref. */
function parts(ref) {
  const [owner, repo] = String(ref.path ?? '').split('/')
  if (!owner || !repo) throw new PlatformError('invalid', 'project path must be owner/repo', { platform: 'github' })
  return { owner, repo }
}

export function createGithubAdapter({ token, apiBase = 'https://api.github.com', fetchImpl = globalThis.fetch } = {}) {
  const platform = 'github'
  if (!token) throw new PlatformError('unauthorized', 'GitHub token is missing', { platform })
  const http = createHttp({ platform, fetchImpl })
  const headers = { Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' }
  const api = (path) => apiBase.replace(/\/+$/, '') + path
  const host = 'github.com'

  async function request(method, path, body) {
    return (await http.request(api(path), { method, headers, body })).body
  }

  return {
    platform,
    host,
    capabilities: CAPABILITIES,

    async verifyAuth() {
      const user = await request('GET', '/user')
      return { login: String(user.login ?? ''), name: user.name ? String(user.name) : undefined, host }
    },

    async listProjects({ page = 1, limit = 50, search = '' } = {}) {
      const items = await request('GET', `/user/repos?affiliation=owner,collaborator,organization_member&sort=updated&per_page=${clampLimit(limit, 100)}&page=${page}`)
      return pageOf(
        (items ?? [])
          .filter((r) => !search || `${r.full_name}`.toLowerCase().includes(search.toLowerCase()))
          .map((r) => ({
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

    async getProject(ref) {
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

    async listIssues(ref, { state = 'open', labels, milestone, assignee, q, page = 1, limit = 30 } = {}) {
      const { owner, repo } = parts(ref)
      const query = new URLSearchParams({ state, per_page: String(clampLimit(limit, 100)), page: String(page), sort: 'updated', direction: 'desc' })
      if (labels) query.set('labels', String(labels))
      if (milestone) query.set('milestone', String(milestone))
      if (assignee) query.set('assignee', String(assignee))
      if (q) query.set('q', String(q))
      const items = await request('GET', `/repos/${owner}/${repo}/issues?${query}`)
      const issues = (items ?? []).filter((i) => !i.pull_request).map((i) => mapIssue(i, { owner, repo, host }))
      return pageOf(issues, { page, limit: clampLimit(limit, 100) })
    },

    async getIssue(ref, number) {
      const { owner, repo } = parts(ref)
      const raw = await request('GET', `/repos/${owner}/${repo}/issues/${number}`)
      if (raw.pull_request) throw new PlatformError('not_found', `#${number} is a pull request, not an issue`, { platform })
      return mapIssue(raw, { owner, repo, host })
    },

    async createIssue(ref, input) {
      const { owner, repo } = parts(ref)
      const body = { title: input.title, body: input.body ?? '' }
      if (input.labels?.length) body.labels = input.labels
      if (input.assignees?.length) body.assignees = input.assignees
      if (input.milestone !== undefined && input.milestone !== null) body.milestone = Number(input.milestone)
      return mapIssue(await request('POST', `/repos/${owner}/${repo}/issues`, body), { owner, repo, host })
    },

    async updateIssue(ref, number, patch) {
      const { owner, repo } = parts(ref)
      const body = {}
      for (const key of ['title', 'body', 'state', 'state_reason', 'labels', 'assignees', 'milestone']) if (patch[key] !== undefined) body[key] = patch[key]
      return mapIssue(await request('PATCH', `/repos/${owner}/${repo}/issues/${number}`, body), { owner, repo, host })
    },

    async commentOnIssue(ref, number, body) {
      const { owner, repo } = parts(ref)
      const raw = await request('POST', `/repos/${owner}/${repo}/issues/${number}/comments`, { body })
      return { id: String(raw.id ?? ''), htmlUrl: raw.html_url ?? '', createdAt: toIso(raw.created_at) }
    },

    async listMilestones(ref, { state = 'open', page = 1, limit = 100 } = {}) {
      const { owner, repo } = parts(ref)
      const raw = await request('GET', `/repos/${owner}/${repo}/milestones?state=${state}&per_page=${clampLimit(limit, 100)}&page=${page}`)
      return (raw ?? []).map((m) => mapMilestone(m, { owner, repo, host }))
    },

    async createMilestone(ref, input) {
      const { owner, repo } = parts(ref)
      const body = { title: input.title }
      if (input.description !== undefined) body.description = input.description
      if (input.dueOn) body.due_on = input.dueOn
      if (input.state) body.state = input.state
      return mapMilestone(await request('POST', `/repos/${owner}/${repo}/milestones`, body), { owner, repo, host })
    },

    async updateMilestone(ref, number, patch) {
      const { owner, repo } = parts(ref)
      const body = {}
      if (patch.title !== undefined) body.title = patch.title
      if (patch.description !== undefined) body.description = patch.description
      if (patch.dueOn !== undefined) body.due_on = patch.dueOn
      if (patch.state !== undefined) body.state = patch.state
      return mapMilestone(await request('PATCH', `/repos/${owner}/${repo}/milestones/${number}`, body), { owner, repo, host })
    },

    async deleteMilestone(ref, number) {
      const { owner, repo } = parts(ref)
      await request('DELETE', `/repos/${owner}/${repo}/milestones/${number}`)
    },

    async listPulls(ref, { state = 'open', page = 1, limit = 30 } = {}) {
      const { owner, repo } = parts(ref)
      const raw = await request('GET', `/repos/${owner}/${repo}/pulls?state=${state}&per_page=${clampLimit(limit, 100)}&page=${page}&sort=updated&direction=desc`)
      return pageOf(
        (raw ?? []).map((p) => mapPull(mapGithubPullList(p), { owner, repo, host })),
        { page, limit: clampLimit(limit, 100) }
      )
    },

    async getPull(ref, number) {
      const { owner, repo } = parts(ref)
      return mapPull(await request('GET', `/repos/${owner}/${repo}/pulls/${number}`), { owner, repo, host })
    },

    async getPullDiff(ref, number) {
      const { owner, repo } = parts(ref)
      const pull = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
      const response = await fetchImpl(api(`/repos/${owner}/${repo}/pulls/${number}`), { headers: { ...headers, Accept: 'application/vnd.github.v3.diff' } })
      const patch = await response.text()
      if (!response.ok) throw new PlatformError('unavailable', `GitHub diff failed with HTTP ${response.status}`, { httpStatus: response.status, platform })
      return { baseSha: pull.base?.sha ?? '', headSha: pull.head?.sha ?? '', patch }
    },

    async commentOnPull(ref, number, body) {
      const { owner, repo } = parts(ref)
      const raw = await request('POST', `/repos/${owner}/${repo}/issues/${number}/comments`, { body })
      return { id: String(raw.id ?? ''), htmlUrl: raw.html_url ?? '', createdAt: toIso(raw.created_at) }
    },

    async submitReview(ref, number, verdict, body = '') {
      const { owner, repo } = parts(ref)
      const event = { approve: 'APPROVE', request_changes: 'REQUEST_CHANGES', comment: 'COMMENT' }[verdict]
      if (!event) throw new PlatformError('invalid', `unknown review verdict ${verdict}`, { platform })
      const raw = await request('POST', `/repos/${owner}/${repo}/pulls/${number}/reviews`, { event, ...(body ? { body } : {}) })
      return { id: String(raw.id ?? ''), state: String(raw.state ?? ''), htmlUrl: raw.html_url ?? '' }
    },

    async mergePull(ref, number, { method = 'merge', expectedHeadSha, deleteBranch = false } = {}) {
      const { owner, repo } = parts(ref)
      const body = { merge_method: method }
      if (expectedHeadSha) body.sha = expectedHeadSha
      const raw = await request('PUT', `/repos/${owner}/${repo}/pulls/${number}/merge`, body)
      if (deleteBranch) await request('DELETE', `/repos/${owner}/${repo}/git/refs/heads/${raw.head?.ref ?? ''}`).catch(() => {})
      return { merged: Boolean(raw.merged), sha: raw.sha ?? '', message: raw.message ?? '' }
    },

    async closePull(ref, number) {
      const { owner, repo } = parts(ref)
      return mapPull(await request('PATCH', `/repos/${owner}/${repo}/pulls/${number}`, { state: 'closed' }), { owner, repo, host })
    },

    async reopenPull(ref, number) {
      const { owner, repo } = parts(ref)
      return mapPull(await request('PATCH', `/repos/${owner}/${repo}/pulls/${number}`, { state: 'open' }), { owner, repo, host })
    }
  }
}

/** The list endpoint omits the draft flag on older responses; keep it when present. */
function mapGithubPullList(raw) {
  return { ...raw, draft: raw.draft ?? raw.isDraft }
}
