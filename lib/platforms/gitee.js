/** Gitee adapter over API v5. The access_token travels as a query parameter and is stripped from every error. */
import { PlatformError } from './errors.js'
import { createHttp } from './http.js'
import { clampLimit, labelsOf, pageOf, toIso, userOf } from './shared.js'

const CAPABILITIES = {
  issues: { list: true, create: true, update: true, comment: true },
  milestones: { list: true, create: true, update: true, delete: true },
  pulls: { list: true, detail: true, diff: true, create: false, comment: true, review: true, merge: true, close: true, checks: false },
  reviewVerdicts: ['force'],
  events: { poll: false }
}

function milestoneOf(raw) {
  if (!raw || typeof raw !== 'object') return null
  const number = Number(raw.number)
  return { number, title: String(raw.title ?? ''), state: raw.state === 'closed' ? 'closed' : 'open' }
}

export function mapIssue(raw, { owner, repo, host }) {
  return {
    platform: 'gitee',
    host,
    projectId: `${owner}/${repo}`,
    id: String(raw.id ?? raw.number),
    number: raw.number ?? raw.id,
    title: String(raw.title ?? ''),
    body: String(raw.body ?? ''),
    state: raw.state === 'closed' || raw.state === 'rejected' ? 'closed' : 'open',
    assignees: raw.assignee ? [userOf(raw.assignee)].filter(Boolean) : [],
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

export function mapMilestone(raw, { owner, repo, host }) {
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

export function mapPull(raw, { owner, repo, host }) {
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

function parts(ref) {
  const [owner, repo] = String(ref.path ?? '').split('/')
  if (!owner || !repo) throw new PlatformError('invalid', 'project path must be owner/repo', { platform: 'gitee' })
  return { owner, repo }
}

export function createGiteeAdapter({ token, apiBase = 'https://gitee.com/api/v5', fetchImpl = globalThis.fetch } = {}) {
  const platform = 'gitee'
  if (!token) throw new PlatformError('unauthorized', 'Gitee access token is missing', { platform })
  const http = createHttp({ platform, fetchImpl, redactUrl: (url) => url.replace(/([?&]access_token=)[^&]*/gi, '$1***') })
  const api = (path) => apiBase.replace(/\/+$/, '') + path
  const host = 'gitee.com'

  async function request(method, path, { query = {}, body } = {}) {
    const response = await http.request(api(path), { method, query: { access_token: token, ...query }, body })
    return response.body
  }

  return {
    platform,
    host,
    apiBase,
    capabilities: CAPABILITIES,

    async verifyAuth() {
      const user = await request('GET', '/user')
      return { login: String(user.login ?? user.name ?? ''), name: user.name ? String(user.name) : undefined, host }
    },

    async listProjects({ page = 1, limit = 50, search = '' } = {}) {
      const raw = await request('GET', '/user/repos', { query: { per_page: clampLimit(limit, 100), page, sort: 'updated', direction: 'desc', ...(search ? { q: search } : {}) } })
      return pageOf(
        (raw ?? []).map((r) => ({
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

    async getProject(ref) {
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

    async listIssues(ref, { state = 'open', labels, milestone, assignee, q, page = 1, limit = 30 } = {}) {
      const { owner, repo } = parts(ref)
      const query = { state: state === 'all' ? 'all' : state, per_page: clampLimit(limit, 100), page, sort: 'updated_at', direction: 'desc' }
      if (labels) query.labels = String(labels)
      if (milestone) query.milestone = String(milestone)
      if (assignee) query.assignee = String(assignee)
      if (q) query.q = String(q)
      const raw = await request('GET', `/repos/${owner}/${repo}/issues`, { query })
      return pageOf(
        (raw ?? []).map((i) => mapIssue(i, { owner, repo, host })),
        { page, limit: clampLimit(limit, 100) }
      )
    },

    async getIssue(ref, number) {
      const { owner, repo } = parts(ref)
      return mapIssue(await request('GET', `/repos/${owner}/${repo}/issues/${number}`), { owner, repo, host })
    },

    async createIssue(ref, input) {
      const { owner, repo } = parts(ref)
      // Gitee's create-issue path is /repos/{owner}/issues; repo is a body field.
      const body = { repo, title: input.title, body: input.body ?? '' }
      if (input.labels?.length) body.labels = Array.isArray(input.labels) ? input.labels.join(',') : String(input.labels)
      if (input.assignee) body.assignee = String(input.assignee)
      if (input.milestone !== undefined && input.milestone !== null) body.milestone = Number(input.milestone)
      return mapIssue(await request('POST', `/repos/${owner}/issues`, { body }), { owner, repo, host })
    },

    async updateIssue(ref, number, patch) {
      const { owner, repo } = parts(ref)
      const body = { repo }
      for (const key of ['title', 'body', 'state', 'labels', 'milestone', 'assignee']) if (patch[key] !== undefined) body[key] = patch[key]
      return mapIssue(await request('PATCH', `/repos/${owner}/issues/${number}`, { body }), { owner, repo, host })
    },

    async commentOnIssue(ref, number, body) {
      const { owner, repo } = parts(ref)
      const raw = await request('POST', `/repos/${owner}/${repo}/issues/${number}/comments`, { body: { body } })
      return { id: String(raw.id ?? ''), htmlUrl: raw.html_url ?? '', createdAt: toIso(raw.created_at) }
    },

    async listMilestones(ref, { state = 'open', page = 1, limit = 100 } = {}) {
      const { owner, repo } = parts(ref)
      const raw = await request('GET', `/repos/${owner}/${repo}/milestones`, { query: { state, per_page: clampLimit(limit, 100), page, sort: 'due_on', direction: 'asc' } })
      return (raw ?? []).map((m) => mapMilestone(m, { owner, repo, host }))
    },

    async createMilestone(ref, input) {
      const { owner, repo } = parts(ref)
      if (!input.dueOn) throw new PlatformError('invalid', 'Gitee milestones require a due date (due_on)', { platform })
      const body = { title: input.title, due_on: input.dueOn }
      if (input.description !== undefined) body.description = input.description
      if (input.state) body.state = input.state
      return mapMilestone(await request('POST', `/repos/${owner}/${repo}/milestones`, { body }), { owner, repo, host })
    },

    async updateMilestone(ref, number, patch) {
      const { owner, repo } = parts(ref)
      const body = {}
      if (patch.title !== undefined) body.title = patch.title
      if (patch.description !== undefined) body.description = patch.description
      if (patch.dueOn !== undefined) body.due_on = patch.dueOn
      if (patch.state !== undefined) body.state = patch.state
      return mapMilestone(await request('PATCH', `/repos/${owner}/${repo}/milestones/${number}`, { body }), { owner, repo, host })
    },

    async deleteMilestone(ref, number) {
      const { owner, repo } = parts(ref)
      await request('DELETE', `/repos/${owner}/${repo}/milestones/${number}`)
    },

    async listPulls(ref, { state = 'open', page = 1, limit = 30 } = {}) {
      const { owner, repo } = parts(ref)
      const raw = await request('GET', `/repos/${owner}/${repo}/pulls`, { query: { state, per_page: clampLimit(limit, 100), page, sort: 'updated', direction: 'desc' } })
      return pageOf(
        (raw ?? []).map((p) => mapPull(p, { owner, repo, host })),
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
      const files = await request('GET', `/repos/${owner}/${repo}/pulls/${number}/files`, { query: { per_page: 100 } })
      const patch = (files ?? []).map((f) => `diff --git a/${f.filename} b/${f.filename}\n${f.patch ?? ''}`).join('\n')
      return { baseSha: pull.base?.sha ?? '', headSha: pull.head?.sha ?? '', patch }
    },

    async commentOnPull(ref, number, body) {
      const { owner, repo } = parts(ref)
      const raw = await request('POST', `/repos/${owner}/${repo}/pulls/${number}/comments`, { body: { body } })
      return { id: String(raw.id ?? ''), htmlUrl: raw.html_url ?? '', createdAt: toIso(raw.created_at) }
    },

    async submitReview(ref, number, verdict, { force = false } = {}) {
      const { owner, repo } = parts(ref)
      if (verdict !== 'force') throw new PlatformError('unsupported', 'Gitee only supports the force review operation; approve/request-changes are not available', { platform })
      await request('POST', `/repos/${owner}/${repo}/pulls/${number}/review`, { query: { force: Boolean(force) } })
      return { id: `${number}:force`, state: 'FORCED', htmlUrl: '' }
    },

    async markTestPassed(ref, number, { force = false } = {}) {
      const { owner, repo } = parts(ref)
      await request('POST', `/repos/${owner}/${repo}/pulls/${number}/test`, { query: { force: Boolean(force) } })
      return { ok: true }
    },

    async mergePull(ref, number, { method = 'merge', expectedHeadSha, deleteBranch = false, closeRelatedIssue = false } = {}) {
      const { owner, repo } = parts(ref)
      if (expectedHeadSha) {
        const pull = await request('GET', `/repos/${owner}/${repo}/pulls/${number}`)
        const head = String(pull.head?.sha ?? '')
        if (head && head !== expectedHeadSha) throw new PlatformError('conflict', `PR head moved from ${expectedHeadSha} to ${head}`, { platform })
      }
      const body = { merge_method: method, prune_source_branch: Boolean(deleteBranch), close_related_issue: Boolean(closeRelatedIssue) }
      const raw = await request('PUT', `/repos/${owner}/${repo}/pulls/${number}/merge`, { body })
      return { merged: true, sha: raw?.sha ?? '', message: raw?.message ?? '' }
    },

    async closePull(ref, number) {
      const { owner, repo } = parts(ref)
      const raw = await request('PATCH', `/repos/${owner}/${repo}/pulls/${number}`, { body: { state: 'closed' } })
      return mapPull(raw, { owner, repo, host })
    },

    async reopenPull(ref, number) {
      const { owner, repo } = parts(ref)
      const raw = await request('PATCH', `/repos/${owner}/${repo}/pulls/${number}`, { body: { state: 'open' } })
      return mapPull(raw, { owner, repo, host })
    }
  }
}
