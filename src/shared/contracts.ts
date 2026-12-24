/**
 * Shared domain contracts for dsh-tracker. Pure types only: no Node, Electron or DSH imports, so the
 * Host adapters, HTTP routes, agent tools and the browser client all agree on one vocabulary.
 */

/** Platforms with a built-in adapter. New integrations add a value here and an adapter in host/platforms. */
export type PlatformId = 'github' | 'gitee' | 'gongfeng'

/** One platform account as resolved from DSH credentials / env before an adapter is created. */
export interface AccountConfig {
  platform: PlatformId
  token: string
  apiBase?: string
  label?: string
}

/** A repository reference passed to adapter methods. */
export interface ProjectRef {
  platform: string
  host: string
  path: string
  id: string
  owner?: string
  repo?: string
}

export interface Project {
  platform: string
  host: string
  id: string
  path: string
  webUrl: string
  defaultBranch: string | null
  private: boolean
  description: string
}

export interface PlatformUser {
  login: string
  name?: string
}

export interface Label {
  name: string
  color?: string
}

export interface MilestoneRef {
  number: number
  title: string
  state: 'open' | 'closed'
}

export interface Issue {
  platform: string
  host: string
  projectId: string
  /** Project-scoped display number (#N in the UI). */
  number: number
  /** Stable per-platform identifier; defaults to number when the platform has no separate global id. */
  id: string
  title: string
  body: string
  state: 'open' | 'closed'
  stateReason?: string | null
  rawState?: string | null
  assignees: PlatformUser[]
  labels: Label[]
  milestone: MilestoneRef | null
  author: PlatformUser | null
  createdAt: string | null
  updatedAt: string | null
  closedAt: string | null
  commentCount: number | null
  webUrl: string
  isPull: boolean
}

export interface Milestone {
  platform: string
  host: string
  projectId: string
  id: string
  number: number
  title: string
  description: string
  state: 'open' | 'closed'
  dueOn: string | null
  createdAt: string | null
  updatedAt: string | null
  closedAt: string | null
  openIssues: number | null
  closedIssues: number | null
  webUrl: string
}

export interface PullRef {
  ref: string
  sha: string
}

export interface Pull {
  platform: string
  host: string
  projectId: string
  number: number
  /** Stable per-platform identifier (Gongfeng global id); defaults to number. */
  id: string
  title: string
  body: string
  state: 'open' | 'closed' | 'merged'
  isDraft: boolean
  mergeable: boolean | null
  mergeableState: string | null
  reviewDecision: string | null
  head: PullRef
  base: PullRef
  author: PlatformUser | null
  stats: { additions: number | null; deletions: number | null; changedFiles: number | null }
  mergedAt: string | null
  createdAt: string | null
  updatedAt: string | null
  webUrl: string
}

export interface Comment {
  id: string
  body: string
  author: PlatformUser | null
  createdAt: string | null
  updatedAt: string | null
  webUrl: string
}

export interface CheckItem {
  id: string | null
  name: string
  status: string
  conclusion: string | null
  url: string
  app: string
  startedAt: string | null
  completedAt: string | null
  summary: string
  source: string
}

export type CheckRollupState = 'none' | 'success' | 'pending' | 'failure'

export interface PullChecks {
  sha: string
  state: CheckRollupState
  checks: CheckItem[]
  requiredKnown: boolean
  required: string[]
  missing: string[]
  satisfied: boolean
  stale: boolean
  fetchedAt?: string
}

export interface Review {
  id: string
  author: PlatformUser | null
  state: string
  body: string
  submittedAt: string | null
  webUrl: string
}

export interface ReviewComment {
  id: string
  body: string
  author: PlatformUser | null
  createdAt: string | null
  updatedAt: string | null
  webUrl: string
  path: string
  line: number | null
  side: string | null
  inReplyTo: string | null
  reviewId: string | null
  resolved: boolean | null
  diffPosition?: number | null
}

export interface PullDiff {
  baseSha: string
  headSha: string
  patch: string
  truncated?: boolean
}

export interface Readiness {
  ready: boolean
  uncertain?: boolean
  blockers: string[]
  warnings: string[]
  mergeable: boolean | null
  mergeableState: string | null
  reviewDecision: string | null
  checks: {
    state: string
    sha: string
    satisfied: boolean
    stale: boolean
    requiredKnown: boolean
    required: string[]
    missing: string[]
  } | null
  reviews: { total: number; approved: number; changesRequested: number }
  unresolvedReviewComments: number
}

export interface WriteResult {
  id: string
  htmlUrl?: string
  createdAt?: string | null
  number?: number
  state?: string
  webUrl?: string
}

export interface PageInfo {
  nextPage: number | null
  total?: number | null
}

export interface Page<T> {
  items: T[]
  page: PageInfo
}

export interface InboxItem {
  bucket: string
  kind: 'issue' | 'pr'
  platform: string
  host: string
  project: string
  number: number
  title: string
  state: 'open' | 'closed'
  isDraft: boolean
  author: PlatformUser | null
  url: string
  updatedAt: string | null
  labels: string[]
}

export interface InboxResult {
  pages: Record<string, InboxItem[]>
  errors: { bucket: string; code: string; message: string }[]
}

export interface SearchResult {
  total: number | null
  items: any[]
}

/** Capability declarations. Every boolean listed as true must name an implemented adapter method. */
export interface PlatformCapabilities {
  issues: Record<string, boolean>
  milestones: Record<string, boolean>
  pulls: Record<string, boolean>
  reviewVerdicts: string[]
  inbox?: { list: boolean }
  events?: { poll: boolean }
}

export type ReviewVerdict = string

/** Adapter input shapes (kept structural; adapters validate their own platform rules). */
export interface CreateIssueInput {
  title: string
  body?: string
  labels?: string[]
  assignees?: string[]
  assignee?: string
  milestone?: number | null
}
export interface UpdateIssuePatch {
  title?: string
  body?: string
  state?: string
  state_reason?: string
  labels?: string[] | string
  assignees?: string[]
  assignee?: string
  milestone?: number | string | null
}
export interface MilestoneInput {
  title: string
  description?: string
  dueOn?: string | null
  state?: string
}
export interface MilestonePatch {
  title?: string
  description?: string
  dueOn?: string | null
  state?: string
}
export interface CreatePullInput {
  title: string
  head: string
  base: string
  body?: string
  draft?: boolean
}

/**
 * The platform contract every adapter implements. Optional methods are the ones not every platform can
 * provide (cross-repo search/inbox, submitted review list, marking a draft ready). Callers must consult
 * `capabilities` (or the optional method) instead of branching on a platform name.
 */
export interface PlatformAdapter {
  platform: string
  host: string
  apiBase?: string
  capabilities: PlatformCapabilities

  verifyAuth(): Promise<PlatformUser & { host?: string }>
  listProjects(options?: { page?: number; limit?: number; search?: string }): Promise<Page<Project>>
  getProject(ref: ProjectRef): Promise<Project>

  listIssues(
    ref: ProjectRef,
    options?: { state?: string; labels?: string; milestone?: string; assignee?: string; q?: string; page?: number; limit?: number }
  ): Promise<Page<Issue>>
  getIssue(ref: ProjectRef, number: string | number): Promise<Issue>
  createIssue(ref: ProjectRef, input: CreateIssueInput): Promise<Issue>
  updateIssue(ref: ProjectRef, number: string | number, patch: UpdateIssuePatch): Promise<Issue>
  commentOnIssue(ref: ProjectRef, number: string | number, body: string): Promise<WriteResult>
  listIssueComments(ref: ProjectRef, number: string | number, options?: { page?: number; limit?: number }): Promise<Page<Comment>>

  listMilestones(ref: ProjectRef, options?: { state?: string; page?: number; limit?: number }): Promise<Milestone[]>
  createMilestone(ref: ProjectRef, input: MilestoneInput): Promise<Milestone>
  updateMilestone(ref: ProjectRef, number: string | number, patch: MilestonePatch): Promise<Milestone>
  deleteMilestone(ref: ProjectRef, number: string | number): Promise<void>

  listPulls(ref: ProjectRef, options?: { state?: string; page?: number; limit?: number; head?: string }): Promise<Page<Pull>>
  getPull(ref: ProjectRef, number: string | number): Promise<Pull>
  createPull(ref: ProjectRef, input: CreatePullInput): Promise<Pull>
  getPullDiff(ref: ProjectRef, number: string | number): Promise<PullDiff>
  getPullChecks(ref: ProjectRef, number: string | number): Promise<PullChecks>
  getPullReadiness(ref: ProjectRef, number: string | number): Promise<Readiness>
  listReviewComments(ref: ProjectRef, number: string | number, options?: { page?: number; limit?: number }): Promise<Page<ReviewComment>>
  createReviewComment(
    ref: ProjectRef,
    number: string | number,
    input: { body: string; path: string; line?: number; side?: string; position?: number; commitId?: string }
  ): Promise<ReviewComment>
  commentOnPull(ref: ProjectRef, number: string | number, body: string): Promise<WriteResult>
  listPullComments(ref: ProjectRef, number: string | number, options?: { page?: number; limit?: number }): Promise<Page<Comment>>
  submitReview(
    ref: ProjectRef,
    number: string | number,
    verdict: string,
    extra?: any
  ): Promise<{ id: string; state: string; htmlUrl: string }>
  mergePull(
    ref: ProjectRef,
    number: string | number,
    options: {
      method?: string
      expectedHeadSha: string
      deleteBranch?: boolean
      canDeleteRepo?: ((project: string) => boolean) | null
      closeRelatedIssue?: boolean
    }
  ): Promise<{ merged: boolean; sha: string; message: string; branchDeleted?: boolean | null; warning?: string }>
  closePull(ref: ProjectRef, number: string | number): Promise<Pull>
  reopenPull(ref: ProjectRef, number: string | number): Promise<Pull>

  // Optional capabilities. Presence + capabilities drive the UI and tool surface.
  searchIssues?(query: string, options?: { limit?: number }): Promise<SearchResult>
  listInbox?(options?: { limit?: number }): Promise<InboxResult>
  listReviews?(ref: ProjectRef, number: string | number, options?: { page?: number; limit?: number }): Promise<Page<Review>>
  markPullReady?(ref: ProjectRef, number: string | number): Promise<Pull>
  markTestPassed?(ref: ProjectRef, number: string | number, options?: { force?: boolean }): Promise<{ ok: boolean }>
}

/** Stable error codes shared by Host routes and the client. */
export type ErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'rate_limited'
  | 'unavailable'
  | 'unsupported'
  | 'invalid'
  | 'invalid_response'
  | 'network'

/** Policy derived from plugin config; used by every read/write path. */
export interface Policy {
  writeEnabled: boolean
  allowRepos: string[]
  dryRun: boolean
  allowHosts: string[]
  agentWrites: boolean
}
