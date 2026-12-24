/** Model-facing tool: let DSH read the Project tracker and, when explicitly allowed, act on it. */
import { policyOf } from './tracker.js'
import { buildRegistry } from './tracker.js'
import { resolveAccountsWithCli } from './config.js'
import { createRoutes, splitProject } from './routes.js'
import { runAsAgent, assertWritePolicy } from './writegateway.js'
import { writePayloadFor, writeResultText } from './toolwrite.js'
import { PlatformError } from './platforms/errors.js'
import { readRepoDetail, scanRepos } from './localgit.js'
import { applyAttention, attentionPolicy, withAttention } from './attention.js'
import { loadFlow } from './flows.js'
import { buildInbox, renderInbox } from './inbox.js'
import { collectChanges, markLastSeen, readLastSeen, renderChanges } from './lastseen.js'
import { collectMilestoneSummary, renderMilestoneSummary } from './milestone-summary.js'
import { collectDigest, renderDigest } from './digest.js'
import {
  ticketPolicy,
  ticketRepoList,
  listTickets,
  getTicket,
  createTicket,
  cancelTicket,
  retryTicket,
  queueTicketRun,
  pollTicketRepo,
  pollTicketTriggers,
  runningTicket,
  needsApproval,
  approveTicket
} from './tickets.js'

export const TOOL_NAME = 'tracker'

const READ_ACTIONS = [
  'status',
  'projects',
  'issues',
  'issue',
  'pulls',
  'pull',
  'pull_checks',
  'pull_reviews',
  'pull_readiness',
  'pull_review_comments',
  'milestones',
  'local',
  'local_repo',
  'inbox',
  'changes',
  'milestone_progress',
  'digest'
]
/** Local-only cursor action (writes stateDir/lastSeen.json, never a remote write). */
const CHANGES_MARK_ACTION = 'changes_mark'
/** Write actions: each one maps to the same HTTP route the UI calls, so validation, write gates, dry-run, idempotency and audit are shared. */
export const WRITE_ACTIONS = [
  'issue_create',
  'issue_update',
  'issue_comment',
  'pull_create',
  'pull_comment',
  'pull_review_comment',
  'pull_review',
  'pull_merge',
  'pull_close',
  'pull_ready',
  'milestone_create',
  'milestone_update',
  'milestone_delete'
]
const TICKET_ACTIONS = ['tickets', 'ticket', 'ticket_create', 'ticket_run', 'ticket_cancel', 'ticket_retry', 'ticket_poll', 'flow', 'flow_start']
const ACTIONS = [...READ_ACTIONS, ...WRITE_ACTIONS, ...TICKET_ACTIONS, CHANGES_MARK_ACTION]

/** Static tool metadata: name, description, schema, output renderer. */
export const TRACKER_TOOL = {
  name: TOOL_NAME,
  description: [
    'Read and (when allowed) act on the Project tracker: GitHub and Gitee repositories, issues (MR/PR), milestones and pull requests for the configured accounts.',
    'Use action="status" first to see which platforms are connected and whether writes are allowed.',
    'READ: action="projects" lists visible repositories (optional platform); action="issues" lists issues (optional platform/project/state/labels/q/page);',
    'action="issue" reads one issue and its comments (needs platform, project, number); action="pulls" lists pull requests (needs project);',
    'action="pull" reads one PR (description, branches, stats, mergeable/reviewDecision when the platform reports them, comments); action="pull_checks" reads CI checks with required/satisfied/stale semantics for a PR; action="pull_reviews" reads submitted reviews for a PR; action="pull_review_comments" reads inline review comments for a PR; action="pull_readiness" returns an advisory merge-readiness summary (blockers, warnings, mergeable, reviewDecision, checks, reviews) — it never merges and never claims an unknown gate is satisfied; action="milestones" lists milestones (needs project).',
    'action="local" lists local git repositories on this machine (read from DSH workspace roots / localRoots): branch, uncommitted changes, ahead/behind, last commit; action="local_repo" reads one local repo (needs dir) with recent commits, branches and uncommitted diff stats.',
    'action="inbox" returns the cross-repo read-only inbox (optional limit): assigned issues, PRs awaiting my review, and my open PRs whose CI is failing, grouped as buckets + counts. It only reads — never assigns, reviews or merges.',
    'action="digest" returns a read-only weekly/standup Markdown digest for the last N days (optional days=1..30, default 7): merged PRs, closed issues assigned to me, PRs and issues I opened. GitHub only; Gitee reports unsupported. It never writes.',
    'action="milestone_progress" returns a read-only cross-repo milestone progress summary (optional state=open|closed|all): title, project, number, due date, open/closed counts, percent, overdue, plus errors[] per failed repo. It never writes.',
    'action="changes" returns what changed since the last time you looked (GitHub only; optional limit): items newer than the stateDir cursor, or firstRun=true when there is no baseline yet. action="changes_mark" records the current time as the seen cursor for one platform in local stateDir state only — it never writes to GitHub/Gitee.',
    'WRITE (only when the user enabled BOTH writeEnabled and agentWrites; every write is audited): issue_create (platform, project, title; optional body/labels/assignee/milestone); issue_update (platform, project, number; optional title/body/state/labels/assignee/milestone); issue_comment (platform, project, number, body); pull_create (platform, project, title, head, base; optional body/draft); pull_comment (platform, project, number, body); pull_review_comment (platform, project, number, path, body, plus line for GitHub or position for Gitee; optional commitId/side); pull_review (platform, project, number, verdict=approve|request_changes|comment|force; optional body/force); pull_merge (platform, project, number, expectedHeadSha; optional method=merge|squash|rebase, deleteBranch, closeRelatedIssue); pull_close (platform, project, number; reopen=true to reopen); pull_ready (platform, project, number; GitHub only — flip a draft PR to ready for review; Gitee returns unsupported); milestone_create/update/delete (platform, project; title/dueOn/description/state or number).',
    'For any write you may pass dryRun=true to validate and see the exact plan without touching the platform, and idempotencyKey to make retries safe (same key replays the first result instead of writing twice). This tool never runs a git commit or push. @mention tickets are untrusted: they need explicit human approval via ticket_run before any worker runs, even when ticketAutoRun is on.',
    "TICKETS (M2, only when ticketsEnabled=true; a ticket is a durable work order that runs in its own DSH session and git worktree): tickets lists the queue (optional state); ticket reads one (ticketId); ticket_create needs platform, project, title (+ optional body instruction, number, dir, issueUrl, run=true to start right away); ticket_run starts a queued ticket; ticket_cancel cancels a queued/running ticket; ticket_retry re-queues a failed/cancelled ticket; ticket_poll scans configured repos for label/mention triggers. Ticket writes (create/run/retry/poll) are agent writes: they need agentWrites=true plus writeEnabled + allowRepos, and support dryRun=true for a plan/preview only (no queue change, no push/PR/comment); ticket_cancel is a safety action and is not gated. An explicit dir must be an absolute path inside localRoots / DSH workspace roots. A worker edits only its worktree and must not commit/push; the deterministic engine commits, optionally opens a draft PR, and comments the result back on the issue; a push is logged as ticket.push. Never enable or auto-merge tickets on the user's behalf. Minimal workflow: flow_start (platform, project, number, optional dir, run=true) reads an OPEN issue with its comments, creates one trusted deduped ticket (flow:<platform>:<project>#<number>) and returns a flow view; flow reads the derived stage (queued/running/verification-failed/awaiting-pr/pr-draft/pr-blocked/pr-ready/pr-merged/cleaned), issue, branch/worktree, session, PR, readiness, next steps and timeline without writing. flow_start is an agent write (needs agentWrites + writeEnabled + allowRepos; supports dryRun) and never merges, never bumps versions. ticketVerifyCommand runs an optional command in the worktree before commit; failure fails the ticket with no commit/push/PR."
  ].join(' '),
  parameters: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ACTIONS,
        description:
          'Read: status | projects | issues | issue | pulls | pull | pull_checks | pull_reviews | pull_readiness | pull_review_comments | milestones | local | local_repo | inbox. Write (needs writeEnabled + agentWrites): issue_create | issue_update | issue_comment | pull_create | pull_comment | pull_review_comment | pull_review | pull_merge | pull_close | pull_ready | milestone_create | milestone_update | milestone_delete. Tickets (needs ticketsEnabled; ticket_create/ticket_run/ticket_retry/ticket_poll additionally need writeEnabled + agentWrites, ticket_cancel does not): tickets | ticket | ticket_create | ticket_run | ticket_cancel | ticket_retry | ticket_poll | flow | flow_start. flow is read-only; flow_start is an agent write from an OPEN issue.'
      },
      platform: {
        type: 'string',
        enum: ['github', 'gitee'],
        description: 'Platform (required for issue/pull/milestone reads and every write; optional filter for projects/issues).'
      },
      project: { type: 'string', description: 'Repository as owner/repo (required for issue/pull/milestone reads and every write).' },
      state: {
        type: 'string',
        enum: ['open', 'closed', 'all'],
        description: 'State filter for issues/pulls/milestones (default: open). For issue_update / milestone_update: open or closed only.'
      },
      q: { type: 'string', description: 'Optional issue search text (title/body) for action=issues.' },
      labels: { type: 'string', description: 'Comma-separated labels: filter for action=issues; labels to set for issue_create / issue_update.' },
      assignee: { type: 'string', description: 'Assignee login: filter for action=issues; assignee to set for issue_create / issue_update.' },
      milestone: { type: 'string', description: 'Milestone number or title filter for action=issues; milestone number to set for issue_create / issue_update.' },
      number: {
        type: 'string',
        description: 'Issue, pull request or milestone number/id (required for issue/pull/milestone reads that take one, and for every update/comment/merge/close/delete write).'
      },
      dir: {
        type: 'string',
        description:
          'Absolute local repository directory (required for action=local_repo; optional filter for action=local; ticket_create only accepts a path inside localRoots / DSH workspace roots).'
      },
      page: { type: 'integer', description: 'Page number (default 1).' },
      limit: { type: 'integer', description: 'Items per page (default 30, max 100).' },
      title: { type: 'string', description: 'Write: issue, pull request or milestone title (issue_create, pull_create, milestone_create, issue_update, milestone_update).' },
      body: {
        type: 'string',
        description: 'Write: comment text (issue_comment, pull_comment, pull_review_comment) or PR / issue / review body (issue_create, issue_update, pull_create, pull_review).'
      },
      head: { type: 'string', description: 'Write: source branch for pull_create.' },
      base: { type: 'string', description: 'Write: target branch for pull_create.' },
      draft: { type: 'boolean', description: 'Write: create the pull request as a draft (pull_create).' },
      verdict: {
        type: 'string',
        enum: ['approve', 'request_changes', 'comment', 'force'],
        description: 'Write: review verdict for pull_review (GitHub: approve/request_changes/comment; Gitee: force or comment).'
      },
      force: { type: 'boolean', description: 'Write: force flag for pull_review on Gitee.' },
      path: { type: 'string', description: 'Write: repo-relative file path for an inline review comment (pull_review_comment).' },
      line: { type: 'integer', description: 'Write: new-file line number for a GitHub inline review comment (pull_review_comment).' },
      position: { type: 'integer', description: 'Write: 1-based diff position for a Gitee inline review comment (pull_review_comment).' },
      side: { type: 'string', enum: ['LEFT', 'RIGHT'], description: 'Write: diff side for a GitHub inline review comment (default RIGHT).' },
      commitId: { type: 'string', description: 'Write: optional commit id for pull_review_comment.' },
      expectedHeadSha: { type: 'string', description: 'Write: the PR head SHA you reviewed; pull_merge refuses if the head moved.' },
      method: { type: 'string', enum: ['merge', 'squash', 'rebase'], description: 'Write: merge method for pull_merge (default merge).' },
      deleteBranch: { type: 'boolean', description: 'Write: delete the source branch after pull_merge.' },
      closeRelatedIssue: { type: 'boolean', description: 'Write: close the related issue (Gitee pull_merge).' },
      reopen: { type: 'boolean', description: 'Write: with pull_close, reopen the pull request instead of closing it.' },
      dueOn: { type: 'string', description: 'Write: milestone due date, ISO date (milestone_create/update).' },
      description: { type: 'string', description: 'Write: milestone description (milestone_create/update).' },
      dryRun: {
        type: 'boolean',
        description: 'Write: validate and return the plan without calling the platform. Tickets: preview only — no queue change, and no push/PR/comment.'
      },
      idempotencyKey: { type: 'string', description: 'Write: caller-chosen key; a retry with the same key replays the first result instead of writing twice.' },
      ticketId: { type: 'string', description: 'Ticket id for ticket / ticket_run / ticket_cancel / ticket_retry.' },
      run: { type: 'boolean', description: 'Tickets: ticket_create/ticket_retry/ticket_poll — start the queued worker in the background immediately.' },
      issueUrl: { type: 'string', description: 'Tickets: source issue/comment URL to link on the ticket.' }
    },
    required: ['action'],
    additionalProperties: false
  },
  output: {
    schema: { type: 'string' },
    render: (_args, value) => [{ type: 'text', text: String(value) }]
  },
  timeoutMs: 60000
}

/** Bind the tool definition to the live plugin context/config; the registry calls execute(args, exec). */
export function createTrackerTool(ctx, config = {}) {
  return {
    ...TRACKER_TOOL,
    async execute(args, exec) {
      try {
        return await runTracker(args, exec, { ctx, config })
      } catch (error) {
        const code = error?.code ?? 'unavailable'
        return `错误 (${code}): ${String(error?.message ?? error).slice(0, 600)}`
      }
    }
  }
}

const ACTIONS_LIST = ACTIONS.join(', ')
void ACTIONS_LIST

function intArg(value, fallback, min, max) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.floor(n)))
}

// Same bounded-id rule the HTTP routes use: `number` is interpolated into upstream URL
// paths, so the read actions must not accept slashes/dots/whitespace either.
function plainId(value, name = 'number') {
  const text = String(value ?? '').trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(text)) throw new PlatformError('invalid', `${name} must be a plain id (letters, digits, _ or -)`)
  return text
}

function stateArg(value) {
  const state = String(value ?? 'open')
  if (!['open', 'closed', 'all'].includes(state)) throw new PlatformError('invalid', 'state must be open, closed or all')
  return state
}

function lineOfIssue(issue) {
  const labels = Array.isArray(issue.labels) ? issue.labels.map((l) => (typeof l === 'string' ? l : l?.name)).filter(Boolean) : []
  const author = issue.author?.login ? '@' + issue.author.login : ''
  return `- #${issue.number} [${issue.state}${issue.stateReason ? '/' + issue.stateReason : ''}] ${issue.title}${labels.length ? ' · ' + labels.map((l) => '`' + l + '`').join(' ') : ''}${author ? ' · ' + author : ''}${issue.updatedAt ? ' · ' + issue.updatedAt.slice(0, 10) : ''}`
}

function lineOfPull(pull) {
  return `- #${pull.number} [${pull.state === 'merged' ? 'merged' : pull.isDraft ? 'draft' : pull.state}] ${pull.title} · ${pull.head?.ref ?? '?'} → ${pull.base?.ref ?? '?'}${pull.author?.login ? ' · @' + pull.author.login : ''}${pull.updatedAt ? ' · ' + pull.updatedAt.slice(0, 10) : ''}`
}

function lineOfMilestone(ms) {
  const progress = ms.openIssues !== null || ms.closedIssues !== null ? ` · ${ms.closedIssues ?? 0}/${(ms.closedIssues ?? 0) + (ms.openIssues ?? 0)} closed` : ''
  return `- #${ms.number} [${ms.state}] ${ms.title}${ms.dueOn ? ' · due ' + String(ms.dueOn).slice(0, 10) : ''}${progress}`
}

/** Resolve the registry once per call; policy is read at call time so config changes apply. */
export async function runTracker(args = {}, exec = {}, { ctx, config = {}, loadAccounts, fetchImpl = globalThis.fetch } = {}) {
  const action = String(args?.action ?? '')
  if (!ACTIONS.includes(action)) throw new PlatformError('invalid', `action must be one of: ${ACTIONS.join(', ')}`)
  if (!ctx) throw new PlatformError('unavailable', 'Project tracker context is unavailable')
  const policy = policyOf(config)
  // Local actions, ticket actions and writes never use `reg` here: resolving accounts can
  // synchronously run the GitHub CLI (`gh auth token`, up to 8s per candidate) and should
  // not delay read-only local inspection or queue management.
  let reg = null
  const registry = async () => {
    if (!reg) {
      const accounts = await (loadAccounts ? loadAccounts() : resolveAccountsWithCli(ctx, config))
      reg = buildRegistry(accounts, policy, { fetchImpl })
    }
    return reg
  }
  const signal = exec?.signal
  const checkAbort = () => {
    if (signal?.aborted) throw new PlatformError('unavailable', 'cancelled')
  }
  const platform = args?.platform ? String(args.platform) : ''
  const project = args?.project ? String(args.project) : ''

  if (action === 'digest') {
    checkAbort()
    const days = intArg(args?.days, 7, 1, 30)
    const reg = await registry()
    const value = await collectDigest({ adapters: reg.adapters, problems: reg.problems, days })
    return renderDigest(value)
  }

  if (action === 'milestone_progress') {
    checkAbort()
    const state = args?.state ? String(args.state) : 'all'
    if (!['open', 'closed', 'all'].includes(state)) throw new PlatformError('invalid', 'state must be open, closed or all')
    const reg = await registry()
    const value = await collectMilestoneSummary({ adapters: reg.adapters, problems: reg.problems, state })
    return renderMilestoneSummary(value)
  }

  if (action === 'changes' || action === 'changes_mark') {
    checkAbort()
    const platformArg = args?.platform ? String(args.platform) : ''
    const platform = platformArg || 'github'
    if (!['github', 'gitee'].includes(platform)) throw new PlatformError('invalid', 'platform must be github or gitee')
    const reg = await registry()
    if (action === 'changes_mark') {
      if (!reg.adapters.some((a) => a.platform === platform)) throw new PlatformError('invalid', platform + ' is not connected')
      const at = new Date().toISOString()
      const saved = await markLastSeen(ctx, config, { at, platforms: [platform] })
      return '已记录 lastSeen 游标（本地 stateDir，仅此平台）：' + platform + ' = ' + saved.platforms[platform] + '\n下一次 action=changes 只会返回此后更新/新建的条目。'
    }
    const limit = intArg(args.limit, 20, 1, 100)
    const store = await readLastSeen(ctx, config)
    const value = await collectChanges({ adapters: reg.adapters, problems: reg.problems, store, limit, wanted: platformArg })
    return renderChanges(value)
  }

  if (action === 'inbox') {
    checkAbort()
    const limit = intArg(args.limit, 20, 1, 100)
    const reg = await registry()
    const items = []
    const errors = [...reg.problems]
    for (const adapter of reg.adapters) {
      checkAbort()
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
    return renderInbox(buildInbox({ items, errors }))
  }

  if (action === 'local' || action === 'local_repo') {
    checkAbort()
    if (action === 'local_repo') {
      if (!args.dir) throw new PlatformError('invalid', 'dir (an absolute local repository path) is required for action=local_repo')
      const snapshot = await scanRepos(ctx, config)
      const repo = snapshot.repos.find((r) => r.dir === String(args.dir))
      if (!repo) throw new PlatformError('not_found', 'local repository not found in the configured roots: ' + String(args.dir).slice(0, 200))
      const detail = await readRepoDetail(repo.dir)
      const lines = [
        `# local ${repo.name} · ${repo.branch}`,
        '',
        `目录: ${repo.dir}`,
        `上游: ${repo.upstream || '(none)'} · ahead ${repo.ahead} / behind ${repo.behind}`,
        `未提交: ${repo.changed.length} 项`,
        `需要注意: ${withAttention(repo, attentionPolicy(config)).attention.reasons.join(', ') || '(none)'}`
      ]
      for (const c of repo.changed.slice(0, 50)) lines.push(`  ${c.code} ${c.file}`)
      lines.push('', '## 最近提交')
      for (const c of detail.commits.slice(0, 10)) lines.push(`- ${c.sha} · ${c.date} · ${c.author} · ${c.subject}`)
      lines.push('', `## 分支 (${detail.branches.length})`)
      for (const b of detail.branches.slice(0, 20)) lines.push(`- ${b.name} · ${b.sha} · ${b.date}`)
      if (detail.numstat.length) {
        lines.push('', '## 未提交变动')
        for (const n of detail.numstat.slice(0, 50)) lines.push(`- ${n.file} · +${n.add ?? '?'} -${n.del ?? '?'}`)
      }
      return lines.join('\n')
    }
    const snapshot = applyAttention(await scanRepos(ctx, config), config)
    const q = String(args.q ?? '')
      .trim()
      .toLowerCase()
    const dirFilter = args.dir ? String(args.dir) : ''
    const repos = snapshot.repos.filter((r) => (!dirFilter || r.dir === dirFilter) && (!q || r.name.toLowerCase().includes(q) || r.dir.toLowerCase().includes(q)))
    const filtered = repos.length !== snapshot.counts.total
    const lines = [
      `# 本地 git 仓库 (${filtered ? `匹配 ${repos.length} / 共 ${snapshot.counts.total}` : snapshot.counts.total})`,
      '',
      `扫描根: ${snapshot.roots.join(', ') || '(none)'} · 来源: ${snapshot.source}`,
      `未提交 ${snapshot.counts.dirty} · 未推送 ${snapshot.counts.ahead} · 无上游 ${snapshot.counts.noUpstream} · 无提交 ${snapshot.counts.noCommits} · 需要注意 ${snapshot.counts.attention ?? 0}`,
      `attention 规则: behind=${snapshot.attentionPolicy.behind} · noUpstream=${snapshot.attentionPolicy.noUpstream} · staleDays=${snapshot.attentionPolicy.staleDays}`,
      ''
    ]
    for (const r of repos) {
      const flags = []
      if (r.changed.length) flags.push(`dirty:${r.changed.length}`)
      if (r.ahead) flags.push(`ahead:${r.ahead}`)
      if (r.behind) flags.push(`behind:${r.behind}`)
      if (!r.upstream) flags.push('no-upstream')
      if (!r.hasCommits) flags.push('no-commits')
      if (r.attention && r.attention.needs) flags.push('attention:' + r.attention.reasons.join('+'))
      lines.push(`- ${r.name} · ${r.branch} · ${flags.length ? flags.join(' ') : 'clean'} · ${r.lastCommit.date || '-'} · ${r.dir}`)
    }
    return lines.join('\n')
  }

  if (action === 'status') {
    const lines = ['# 项目追踪状态', '']
    const reg = await registry()
    if (reg.adapters.length === 0) lines.push('未配置任何平台令牌（GitHub / Gitee 均未连接）。在 DSH 设置 → 项目追踪 里填入令牌。')
    for (const adapter of reg.adapters) {
      try {
        const user = await adapter.verifyAuth()
        lines.push(`- ${adapter.platform}: 已连接 @${user.login}${user.name ? ' (' + user.name + ')' : ''} · host ${adapter.host ?? adapter.platform}`)
      } catch (error) {
        lines.push(`- ${adapter.platform}: 认证失败 (${error?.code ?? 'unavailable'}) ${String(error?.message ?? error).slice(0, 200)}`)
      }
    }
    lines.push(
      '',
      `写操作: ${policy.writeEnabled ? '已开启' : '关闭（只读）'}${policy.dryRun ? ' · dry-run' : ''}${policy.allowRepos.length ? ' · allowRepos: ' + policy.allowRepos.join(', ') : ' · allowRepos: 不限（全部可写）'}`,
      `Agent 写操作（agentWrites）: ${policy.agentWrites ? '已开启' : '关闭（默认）'}${policy.agentWrites ? ' — 可用 issue_create / issue_comment / pull_review 等写 action' : ' — 在 DSH 设置 → 项目追踪 打开 agentWrites，或 profile 的 dsh-tracker config 设 agentWrites: true'}`,
      `工单引擎（ticketsEnabled）: ${ticketPolicy(config).enabled ? '已开启 — 可用 tickets/ticket_create/ticket_run/ticket_poll 等' : '关闭（默认） — 在 DSH 设置 → 项目追踪 → 工单引擎 打开，或 profile config 设 ticketsEnabled: true'}`,
      `改配置: DSH 设置 →「项目追踪」→ 可写策略（writeEnabled / allowRepos）或 profile 的 cordis.patch.yml`
    )
    for (const problem of reg.problems) lines.push(`- problem: ${problem.platform || '(all)'} ${problem.code}: ${problem.message}`)
    return lines.join('\n')
  }

  if (action === 'projects') {
    const reg = await registry()
    const limit = intArg(args.limit, 50, 1, 100)
    const page = intArg(args.page, 1, 1, 1000)
    const search = String(args.q ?? '').trim()
    if (platform && !reg.platforms.includes(platform)) return `${platform} 平台未配置（没有可用令牌）。在 DSH 设置 → 项目追踪 里填入令牌。`
    const targets = platform ? [reg.byPlatform(platform)] : reg.adapters
    if (!targets.length) return '未配置任何平台令牌，没有可读的仓库。可在 DSH 设置 → 项目追踪 填入 GitHub / Gitee 令牌。'
    const lines = ['# 可见仓库', '']
    let hasMore = false
    for (const adapter of targets) {
      checkAbort()
      try {
        const pageResult = await adapter.listProjects({ page, limit, search })
        if (pageResult.page?.nextPage) hasMore = true
        lines.push(`## ${adapter.platform} (${pageResult.items.length})`)
        for (const repo of pageResult.items)
          lines.push(`- ${repo.path}${repo.private ? ' (private)' : ''}${repo.description ? ' — ' + String(repo.description).slice(0, 100) : ''}`)
        if (!pageResult.items.length) lines.push('(无)')
      } catch (error) {
        lines.push(`## ${adapter.platform}: 读取失败 (${error?.code ?? 'unavailable'}) ${String(error?.message ?? error).slice(0, 200)}`)
      }
    }
    if (reg.problems.length) for (const p of reg.problems) lines.push(`- problem: ${p.platform} ${p.code}: ${p.message}`)
    if (hasMore) lines.push('', `还有下一页：传 page=${page + 1}`)
    return lines.join('\n')
  }

  if (TICKET_ACTIONS.includes(action)) return runTrackerTickets(action, args, exec, { ctx, config, loadAccounts, fetchImpl })

  if (!platform || !project) throw new PlatformError('invalid', 'platform and project (owner/repo) are required')

  if (WRITE_ACTIONS.includes(action)) return runTrackerWrite(action, args, exec, { ctx, config, loadAccounts, fetchImpl })
  const activeReg = await registry()
  const ref = splitProject(platform, project)
  const adapter = activeReg.byPlatform(platform)
  const page = intArg(args.page, 1, 1, 1000)
  const limit = intArg(args.limit, 30, 1, 100)
  const state = stateArg(args.state)

  if (action === 'issues') {
    checkAbort()
    const result = await adapter.listIssues(ref, {
      state,
      labels: args.labels ? String(args.labels) : undefined,
      milestone: args.milestone ? String(args.milestone) : undefined,
      assignee: args.assignee ? String(args.assignee) : undefined,
      q: args.q ? String(args.q) : undefined,
      page,
      limit
    })
    const lines = [`# ${platform} ${ref.path} · issues (${state})`, '']
    if (!result.items.length) lines.push('没有匹配的 issue。')
    for (const issue of result.items) lines.push(lineOfIssue(issue), ...(issue.webUrl ? ['  ' + issue.webUrl] : []))
    if (result.page?.total !== null && result.page?.total !== undefined) lines.push('', `共约 ${result.page.total} 条 · page ${page}`)
    if (result.page?.nextPage) lines.push(`还有下一页：传 page=${result.page.nextPage}${result.page.total ? `（共约 ${result.page.total} 条）` : ''}`)
    return lines.join('\n')
  }

  if (action === 'issue') {
    if (!args.number) throw new PlatformError('invalid', 'number is required for action=issue')
    checkAbort()
    const number = plainId(args.number, 'number')
    const issue = await adapter.getIssue(ref, number)
    const comments = adapter.listIssueComments ? await adapter.listIssueComments(ref, number, { page: 1, limit: 30 }).catch(() => null) : null
    const lines = [
      `# ${platform} ${ref.path} #${issue.number} · ${issue.title}`,
      '',
      `状态: ${issue.state}${issue.stateReason ? ' (' + issue.stateReason + ')' : ''} · 作者: ${issue.author?.login ?? '?'} · 更新: ${issue.updatedAt ?? '?'}`
    ]
    if (issue.labels?.length) lines.push('标签: ' + issue.labels.map((l) => (typeof l === 'string' ? l : l.name)).join(', '))
    if (issue.assignees?.length) lines.push('负责人: ' + issue.assignees.map((a) => a.login ?? a).join(', '))
    if (issue.milestone) lines.push(`Milestone: #${issue.milestone.number} ${issue.milestone.title}`)
    if (issue.webUrl) lines.push('链接: ' + issue.webUrl)
    lines.push('', '## 正文', issue.body ? String(issue.body).slice(0, 6000) : '(空)', '', `## 评论 (${comments?.items?.length ?? 0}${comments?.page?.nextPage ? '+' : ''})`)
    if (comments?.items?.length) for (const c of comments.items) lines.push(`- @${c.author?.login ?? '?'} · ${c.createdAt ?? ''}` + '\n' + String(c.body ?? '').slice(0, 1500))
    else lines.push('(暂无评论)')
    return lines.join('\n')
  }

  if (action === 'pulls') {
    checkAbort()
    const result = await adapter.listPulls(ref, { state, page, limit })
    const lines = [`# ${platform} ${ref.path} · pull requests (${state})`, '']
    if (!result.items.length) lines.push('没有匹配的 PR/MR。')
    for (const pull of result.items) lines.push(lineOfPull(pull), ...(pull.webUrl ? ['  ' + pull.webUrl] : []))
    if (result.page?.total !== null && result.page?.total !== undefined) lines.push('', `共约 ${result.page.total} 条 · page ${page}`)
    if (result.page?.nextPage) lines.push(`还有下一页：传 page=${result.page.nextPage}`)
    return lines.join('\n')
  }

  if (action === 'pull') {
    if (!args.number) throw new PlatformError('invalid', 'number is required for action=pull')
    checkAbort()
    const number = plainId(args.number, 'number')
    const pull = await adapter.getPull(ref, number)
    const comments = adapter.listPullComments ? await adapter.listPullComments(ref, number, { page: 1, limit: 30 }).catch(() => null) : null
    const stats =
      pull.stats && (pull.stats.additions !== null || pull.stats.deletions !== null)
        ? ` · +${pull.stats.additions ?? '?'} -${pull.stats.deletions ?? '?'} (${pull.stats.changedFiles ?? '?'} files)`
        : ''
    const lines = [
      `# ${platform} ${ref.path} !${pull.number} · ${pull.title}`,
      '',
      `状态: ${pull.state}${pull.isDraft ? ' (draft)' : ''} · ${pull.head?.ref ?? '?'} → ${pull.base?.ref ?? '?'} · 作者: ${pull.author?.login ?? '?'}${stats}`
    ]
    if (pull.head?.sha) lines.push(`head sha: ${pull.head.sha}`)
    lines.push(
      `mergeable: ${pull.mergeable === null || pull.mergeable === undefined ? '未知' : pull.mergeable} · mergeableState: ${pull.mergeableState ?? '未知'} · reviewDecision: ${pull.reviewDecision ?? '未知'}`
    )
    if (pull.webUrl) lines.push('链接: ' + pull.webUrl)
    lines.push('', '## 描述', pull.body ? String(pull.body).slice(0, 6000) : '(空)', '', `## 评论 (${comments?.items?.length ?? 0}${comments?.page?.nextPage ? '+' : ''})`)
    if (comments?.items?.length) for (const c of comments.items) lines.push(`- @${c.author?.login ?? '?'} · ${c.createdAt ?? ''}` + '\n' + String(c.body ?? '').slice(0, 1500))
    else lines.push('(暂无评论)')
    return lines.join('\n')
  }

  if (action === 'pull_checks') {
    if (!args.number) throw new PlatformError('invalid', 'number is required for action=pull_checks')
    checkAbort()
    const number = plainId(args.number, 'number')
    if (typeof adapter.getPullChecks !== 'function') throw new PlatformError('unsupported', platform + ' does not report pull request checks')
    const pull = await adapter.getPull(ref, number).catch(() => null)
    const value = await adapter.getPullChecks(ref, number)
    if (pull && pull.head?.sha && value.sha && pull.head.sha !== value.sha) {
      value.stale = true
      value.satisfied = false
    }
    const lines = [
      `# ${platform} ${ref.path} !${number} · CI checks`,
      '',
      `状态: ${value.state} · head ${value.sha || '(none)'} · ${value.checks.length} 项` + (value.stale ? ' · STALE（与 PR head 不一致）' : ''),
      ''
    ]
    lines.push(`满足: ${value.satisfied === true ? '是' : '否'}${value.state === 'none' ? '（state=none：无检查不等于通过）' : ''}`)
    if (value.requiredKnown === false) lines.push('必需检查: 未知（无法读取分支保护规则，或仓库没有保护）')
    else lines.push(`必需检查 (${value.required.length}): ${value.required.join(', ') || '(无)'}` + (value.missing?.length ? ` · 缺少: ${value.missing.join(', ')}` : ''))
    if (!value.checks.length) lines.push('', '没有检查项。')
    for (const c of value.checks) lines.push(`- [${c.conclusion || c.status || '?'}] ${c.name}` + (c.url ? ' · ' + c.url : ''))
    return lines.join('\n')
  }

  if (action === 'pull_reviews') {
    if (!args.number) throw new PlatformError('invalid', 'number is required for action=pull_reviews')
    checkAbort()
    const number = plainId(args.number, 'number')
    if (typeof adapter.listReviews !== 'function') throw new PlatformError('unsupported', platform + ' does not expose submitted reviews')
    const result = await adapter.listReviews(ref, number, { page, limit })
    const lines = [`# ${platform} ${ref.path} !${number} · reviews (${result.items.length}${result.page.nextPage ? '+' : ''})`, '']
    if (!result.items.length) lines.push('还没有提交过评审。')
    for (const r of result.items) {
      lines.push(`- [${r.state || '?'}] @${r.author?.login ?? '?'} · ${r.submittedAt ?? ''}`)
      if (r.body) lines.push('  ' + String(r.body).slice(0, 800).replace(/\n/g, '\n  '))
    }
    if (result.page.nextPage) lines.push('', `还有下一页：传 page=${result.page.nextPage}`)
    return lines.join('\n')
  }

  if (action === 'pull_readiness') {
    if (!args.number) throw new PlatformError('invalid', 'number is required for action=pull_readiness')
    checkAbort()
    const number = plainId(args.number, 'number')
    if (typeof adapter.getPullReadiness !== 'function') throw new PlatformError('unsupported', platform + ' does not provide a pull-readiness summary')
    const value = await adapter.getPullReadiness(ref, number)
    const lines = [
      `# ${platform} ${ref.path} !${number} · merge readiness`,
      '',
      `就绪: ${value.ready ? (value.uncertain ? '暂无已知阻塞（有未知项，见提醒）' : '是（建议）') : '否'} · mergeable: ${value.mergeable === null || value.mergeable === undefined ? '未知' : value.mergeable} · mergeableState: ${value.mergeableState ?? '未知'} · reviewDecision: ${value.reviewDecision ?? '未知'}`,
      `评审: ${value.reviews.total} 条（approve ${value.reviews.approved} / changes_requested ${value.reviews.changesRequested}） · 未解决行内评论: ${value.unresolvedReviewComments}`,
      `CI: ${value.checks ? value.checks.state + ' · satisfied=' + value.checks.satisfied + ' · stale=' + value.checks.stale + ' · requiredKnown=' + value.checks.requiredKnown : '未读取'}`
    ]
    if (value.blockers.length) lines.push('', '## 阻塞项（仅建议，不会阻止合并）', ...value.blockers.map((b) => '- ' + b))
    if (value.warnings.length) lines.push('', '## 提醒', ...value.warnings.map((w) => '- ' + w))
    lines.push('', '这是只读建议；真正合并前仍需 `pull_merge` 的 expectedHeadSha 校验。')
    return lines.join('\n')
  }

  if (action === 'pull_review_comments') {
    if (!args.number) throw new PlatformError('invalid', 'number is required for action=pull_review_comments')
    checkAbort()
    const number = plainId(args.number, 'number')
    if (typeof adapter.listReviewComments !== 'function') throw new PlatformError('unsupported', platform + ' does not support inline review comments')
    const result = await adapter.listReviewComments(ref, number, { page, limit })
    const lines = [`# ${platform} ${ref.path} !${number} · inline review comments (${result.items.length}${result.page.nextPage ? '+' : ''})`, '']
    if (!result.items.length) lines.push('没有行内评审评论。')
    for (const c of result.items) {
      lines.push(`- @${c.author?.login ?? '?'} · ${c.path || '?'}${c.line ? ':' + c.line : ''}${c.resolved === true ? ' · resolved' : ''}`)
      lines.push(
        '  ' +
          String(c.body ?? '')
            .slice(0, 1200)
            .replace(/\n/g, '\n  ')
      )
    }
    if (result.page.nextPage) lines.push('', `还有下一页：传 page=${result.page.nextPage}`)
    return lines.join('\n')
  }

  if (action === 'milestones') {
    checkAbort()
    // Adapters return a plain milestone array (the /milestones route wraps it as {items}).
    const list = await adapter.listMilestones(ref, { state, page, limit })
    const lines = [`# ${platform} ${ref.path} · milestones (${state})`, '']
    if (!list.length) lines.push('没有匹配的 milestone。')
    for (const ms of list) {
      lines.push(lineOfMilestone(ms), ...(ms.description ? ['  ' + String(ms.description).replace(/\s+/g, ' ').slice(0, 200)] : []), ...(ms.webUrl ? ['  ' + ms.webUrl] : []))
    }
    if (list.length >= limit) lines.push('', `还有更多：传 page=${page + 1}`)
    return lines.join('\n')
  }

  throw new PlatformError('invalid', `unsupported action: ${action}`)
}

/**
 * Execute one write action by calling the exact HTTP route the UI uses.
 * That keeps validation, writeEnabled/allowRepos, dryRun, idempotency and audit
 * in ONE place; this wrapper only adds the agentWrites gate and actor attribution.
 */
async function runTrackerWrite(action, args, exec, { ctx, config = {}, loadAccounts, fetchImpl = globalThis.fetch }) {
  const policy = policyOf(config)
  if (!policy.agentWrites) {
    throw new PlatformError(
      'forbidden',
      'agent writes are disabled: set agentWrites=true in the dsh-tracker config (DSH 设置 → 项目追踪 → 允许 DSH agent 通过 tracker 写操作) to let the agent use write actions. Until then use read actions only, or ask the user to make the change in the Project tracker UI.'
    )
  }
  const { path: suffix, body } = writePayloadFor(action, args)
  const routes = createRoutes({ ctx, config, loadAccounts, fetchImpl }).routes
  const route = routes.find((r) => r.path.endsWith(suffix))
  if (!route) throw new PlatformError('unsupported', 'no route implements ' + action)
  const actor = { agent: exec?.agent?.id ? String(exec.agent.id) : undefined, callId: exec?.callId ? String(exec.callId) : undefined }
  let response
  try {
    response = await runAsAgent(actor, () =>
      route.fetch(
        new Request('http://localhost/api/dsh-tracker' + suffix, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body)
        })
      )
    )
  } catch (error) {
    throw error instanceof PlatformError ? error : new PlatformError('unavailable', String(error?.message ?? error).slice(0, 300))
  }
  let payload = null
  try {
    payload = await response.json()
  } catch {}
  if (!payload || payload.ok !== true) {
    const code = payload?.error?.code ?? 'unavailable'
    const message = payload?.error?.message ?? 'write request failed with status ' + response.status
    throw new PlatformError(String(code), String(message).slice(0, 600))
  }
  return writeResultText(action, payload.value)
}

/** Ticket-engine tool actions: durable tickets + per-ticket worker sessions (M2, opt-in via ticketsEnabled). */
async function runTrackerTickets(action, args, exec, { ctx, config = {}, loadAccounts, fetchImpl = globalThis.fetch }) {
  const policy = ticketPolicy(config)
  if (action === 'tickets') {
    const value = await listTickets(ctx, config, { state: String(args.state ?? ''), limit: args.limit })
    const lines = [
      '# 工单队列',
      '',
      '工单引擎: ' + (policy.enabled ? '已开启' : '关闭（ticketsEnabled=false）') + ' · autoPr: ' + (policy.autoPr ? 'on' : 'off') + ' · 正在运行: ' + (runningTicket() ?? '无'),
      '',
      '共 ' + value.total + ' 张'
    ]
    for (const t of value.items) {
      lines.push(
        '- ' +
          t.id +
          ' [' +
          t.state +
          '] ' +
          t.trigger +
          ' · ' +
          t.platform +
          ':' +
          t.project +
          (t.number ? ' #' + t.number : '') +
          ' · ' +
          t.title +
          (t.error ? ' · error: ' + String(t.error).slice(0, 100) : '')
      )
    }
    if (!value.items.length) lines.push('(空)')
    return lines.join('\n')
  }
  if (action === 'ticket') {
    const id = String(args.ticketId ?? '')
    if (!id) throw new PlatformError('invalid', 'ticketId is required for action=ticket')
    const t = await getTicket(ctx, config, id)
    const lines = [
      '# 工单 ' + t.id,
      '',
      '- 状态: ' + t.state,
      '- 来源: ' + t.trigger + ' · ' + t.platform + ':' + t.project + (t.number ? ' #' + t.number : ''),
      '- 标题: ' + t.title,
      t.state === 'queued' && t.requiresApproval && t.approved !== true ? '- 待确认: 这条 @提及 工单来自外部评论，需人工确认后 ticket_run 才会启动 worker' : '',
      t.workerSandbox ? '- Worker 沙箱: ' + t.workerSandbox : '',
      t.issueUrl ? '- Issue: ' + t.issueUrl : '',
      t.sessionId ? '- Worker 会话: ' + t.sessionId : '',
      t.worktree && t.worktree.branch ? '- 分支: ' + t.worktree.branch + '（' + t.worktree.path + '）' : '',
      t.prNumber ? '- PR: #' + t.prNumber + ' ' + (t.prUrl ?? '') : '',
      t.verification
        ? '- 验收: ' +
          (t.verification.ok ? '通过' : '失败') +
          ' · ' +
          t.verification.command +
          (t.verification.ok ? '' : ' · ' + String(t.verification.reason ?? '') + ' · ' + String(t.verification.output ?? '').slice(0, 300))
        : '',
      t.error ? '- 错误: ' + t.error : '',
      t.warning ? '- 提醒: ' + t.warning : ''
    ]
    const clean = lines.filter(Boolean)
    if (t.summary) clean.push('', '## Worker 总结', '', String(t.summary).slice(0, 4000))
    if (t.history && t.history.length) {
      clean.push('', '## 历史')
      for (const h of t.history.slice(-20)) clean.push('- ' + h.at.slice(0, 19).replace('T', ' ') + ' [' + h.state + '] ' + h.note)
    }
    return clean.join('\n')
  }
  if (action === 'flow') return runFlowRead(args, { ctx, config, loadAccounts, fetchImpl })
  if (!policy.enabled) throw new PlatformError('forbidden', 'ticket engine is disabled: set ticketsEnabled=true in the dsh-tracker config (DSH 设置 → 项目追踪 → 工单引擎)')
  const gov = policyOf(config)
  /** per-request or configured dryRun: return the plan only, never touch the queue or the platform. */
  const isDry = args.dryRun === true || gov.dryRun === true
  // Stopping a worker is a safety action: ticket_cancel is NOT behind agentWrites /
  // writeEnabled, so an agent can always stop a runaway or stuck ticket. dryRun still
  // previews only (no state change) so a preview request has no side effects.
  if (action === 'ticket_cancel') {
    const id = String(args.ticketId ?? '')
    if (!id) throw new PlatformError('invalid', 'ticketId is required for action=ticket_cancel')
    const current = await getTicket(ctx, config, id)
    if (isDry) {
      return '# ticket_cancel · dry-run（未改变工单状态）\n\n- ticketId: ' + id + '\n- state: ' + current.state + '\n- 去掉 dryRun 后才会真正取消'
    }
    const t = await cancelTicket(ctx, config, id)
    return '# ticket_cancel · ' + t.id + '\n\n- state: ' + t.state
  }
  // Every other ticket-mutating action is an agent write: agentWrites on top of the same
  // writeEnabled + allowRepos gate the HTTP routes use.
  if (!gov.agentWrites) {
    throw new PlatformError(
      'forbidden',
      'agent writes are disabled: set agentWrites=true in the dsh-tracker config (DSH 设置 → 项目追踪 → 允许 DSH agent 通过 tracker 写操作) to let the agent create/run/retry/poll tickets. Until then use read ticket actions only, or ask the user to act in the Project tracker UI.'
    )
  }
  if (action === 'flow_start') {
    assertWritePolicy(gov, String(args.platform ?? ''), String(args.project ?? ''))
    const number = String(args.number ?? '')
    if (!/^\d+$/.test(number)) throw new PlatformError('invalid', 'number (issue number) is required for flow_start')
    const routes = createRoutes({ ctx, config, loadAccounts, fetchImpl }).routes
    const route = routes.find((r) => r.path.endsWith('/flow/start'))
    if (!route) throw new PlatformError('unsupported', 'flow/start route is unavailable')
    const actor = { agent: exec?.agent?.id ? String(exec.agent.id) : undefined, callId: exec?.callId ? String(exec.callId) : undefined }
    const body = { platform: args.platform, project: args.project, number, dir: args.dir, run: args.run === true, ...(isDry ? { dryRun: true } : {}) }
    const response = await runAsAgent(actor, () =>
      route.fetch(new Request('http://localhost/api/dsh-tracker/flow/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }))
    )
    const payload = await response.json().catch(() => null)
    if (!payload || payload.ok !== true) {
      const code = payload?.error?.code ?? 'unavailable'
      throw new PlatformError(String(code), String(payload?.error?.message ?? 'flow/start failed with status ' + response.status).slice(0, 600))
    }
    if (payload.value?.dryRun === true) {
      return '# flow_start · dry-run（未写队列，未启动 worker）\n\n```json\n' + JSON.stringify(payload.value.plan, null, 2) + '\n```'
    }
    const value = payload.value
    const flow = value.flow
    return [
      '# flow_start · ' + (value.replayed ? '已存在（同一 issue 的 flow 已去重）' : '已创建并排队'),
      '',
      '- ticketId: ' + value.ticketId,
      '- issue: ' + flow.platform + ':' + flow.project + ' #' + flow.number + ' · ' + flow.title,
      '- stage: ' + flow.stage + (value.started ? ' · worker 已开始（后台）' : ' · 待 ticket_run 启动 worker'),
      '- 去重键: flow:<platform>:<project>#<number>',
      '',
      '## 下一步',
      ...flow.nextSteps.map((x) => '- ' + x),
      '',
      '用 flow(ticketId) 看实时阶段（issue / 分支 / worktree / 会话 / PR / readiness / timeline）。'
    ].join('\n')
  }
  if (action === 'ticket_create') {
    assertWritePolicy(gov, String(args.platform ?? ''), String(args.project ?? ''))
    const created = await createTicket(ctx, config, {
      platform: args.platform,
      project: args.project,
      title: args.title,
      instruction: args.body ?? args.instruction ?? '',
      number: args.number,
      dir: args.dir,
      trigger: 'manual',
      issueUrl: args.issueUrl ?? '',
      dryRun: isDry
    })
    if (created.dryRun === true) {
      return (
        '# ticket_create · dry-run（未写入队列，未启动 worker）' +
        '\n\n- state: plan' +
        '\n- ' +
        created.plan.platform +
        ':' +
        created.plan.project +
        (created.plan.number ? ' #' + created.plan.number : '') +
        ' · ' +
        created.plan.title +
        (args.run === true ? '\n- run=true 在 dry-run 下被忽略；去掉 dryRun 才会真正建单' : '') +
        '\n- 去掉 dryRun 后才会真正创建工单'
      )
    }
    const { ticket, replayed } = created
    let started = false
    if (!replayed && args.run === true && ticket.state === 'queued') {
      started = queueTicketRun(ctx, config, ticket.id).scheduled === true
    }
    return (
      '# ticket_create · ' +
      (replayed ? '已存在（重复触发已去重）' : '已创建') +
      '\n\n- ticketId: ' +
      ticket.id +
      '\n- state: ' +
      ticket.state +
      '\n- ' +
      ticket.platform +
      ':' +
      ticket.project +
      (ticket.number ? ' #' + ticket.number : '') +
      ' · ' +
      ticket.title +
      (started ? '\n- 后台 worker 已排队；用 ticket(ticketId) 查看结果' : '\n- 用 ticket_run(ticketId) 启动 worker')
    )
  }
  if (action === 'ticket_run') {
    const id = String(args.ticketId ?? '')
    if (!id) throw new PlatformError('invalid', 'ticketId is required for action=ticket_run')
    const t = await getTicket(ctx, config, id)
    assertWritePolicy(gov, String(t.platform ?? ''), String(t.project ?? ''))
    if (t.state !== 'queued') throw new PlatformError('conflict', 'ticket ' + id + ' is ' + t.state + ', not queued')
    if (isDry) {
      return (
        '# ticket_run · dry-run（未启动 worker）\n\n- ticketId: ' +
        id +
        '\n- state: ' +
        t.state +
        (needsApproval(t) ? '\n- requiresApproval: true（mention 触发；调用 ticket_run 即视为确认）' : '') +
        '\n- 去掉 dryRun 后才会真正运行'
      )
    }
    // ticket_run is the explicit approval step for a mention-triggered ticket.
    if (needsApproval(t)) await approveTicket(ctx, config, id)
    const scheduling = queueTicketRun(ctx, config, id)
    return (
      '# ticket_run · 已排队\n\n- ticketId: ' +
      id +
      '\n- scheduled: ' +
      (scheduling.scheduled === true ? 'true (已接受进入后台执行；结果以工单状态为准)' : 'false') +
      '\n- worker 会在后台的独立 DSH 会话 + git worktree 中执行；用 ticket(ticketId) 或 tickets 查看状态。\n- 可随时用 ticket_cancel(ticketId) 取消。'
    )
  }
  if (action === 'ticket_retry') {
    const id = String(args.ticketId ?? '')
    if (!id) throw new PlatformError('invalid', 'ticketId is required for action=ticket_retry')
    const current = await getTicket(ctx, config, id)
    assertWritePolicy(gov, String(current.platform ?? ''), String(current.project ?? ''))
    if (isDry) {
      return '# ticket_retry · dry-run（未重新入队）\n\n- ticketId: ' + id + '\n- state: ' + current.state + '\n- 去掉 dryRun 后才会重试'
    }
    const t = await retryTicket(ctx, config, id)
    let started = false
    if (args.run === true) {
      // retry run=true is also an explicit approval for a mention ticket.
      if (needsApproval(t)) await approveTicket(ctx, config, t.id)
      started = queueTicketRun(ctx, config, t.id).scheduled === true
    }
    return '# ticket_retry · ' + t.id + '\n\n- state: ' + t.state + (started ? '\n- 后台 worker 已排队' : '\n- 用 ticket_run(ticketId) 启动 worker')
  }
  if (action === 'ticket_poll') {
    if (args.platform && args.project) {
      assertWritePolicy(gov, String(args.platform), String(args.project))
    } else {
      for (const repo of ticketRepoList(config)) assertWritePolicy(gov, repo.platform, repo.project)
    }
    if (isDry) {
      return (
        '# ticket_poll · dry-run（未扫描、未入队）\n\n- target: ' +
        (args.platform || args.project ? String(args.platform ?? '') + ':' + String(args.project ?? '') : '所有 ticketRepos') +
        '\n- 去掉 dryRun 后才会真正扫描触发'
      )
    }
    const result =
      args.platform && args.project ? await pollTicketRepo(ctx, config, { platform: String(args.platform), project: String(args.project) }) : await pollTicketTriggers(ctx, config)
    let tickets = []
    if (Array.isArray(result.repos)) {
      for (const repo of result.repos) if (repo.tickets) tickets.push(...repo.tickets)
    } else if (result.tickets) tickets = result.tickets
    if (args.run === true) for (const id of tickets) await queueTicketRun(ctx, config, id)
    return (
      '# ticket_poll\n\n- 新入队: ' +
      (tickets.length || result.created || 0) +
      (tickets.length ? '\n' + tickets.map((id) => '- ' + id).join('\n') : '') +
      (args.run === true && tickets.length ? '\n- 后台 worker 已排队' : '') +
      '\n\n' +
      JSON.stringify(result, null, 2).slice(0, 3000)
    )
  }
  throw new PlatformError('invalid', 'unknown ticket action: ' + action)
}

/** Read the minimal flow view: flow(ticketId) or flow(platform, project, number). Never writes. */
async function runFlowRead(args, { ctx, config = {}, loadAccounts, fetchImpl = globalThis.fetch }) {
  let ticket = null
  if (args.ticketId) ticket = await getTicket(ctx, config, String(args.ticketId))
  else {
    const platform = String(args.platform ?? '')
    const project = String(args.project ?? '')
    const number = String(args.number ?? '')
    if (!platform || !project || !number) throw new PlatformError('invalid', 'flow needs ticketId, or platform + project + number (the issue)')
    const listed = await listTickets(ctx, config, { limit: 500 })
    ticket = listed.items.find((t) => t.platform === platform && t.project === project && String(t.number ?? '') === number) ?? null
  }
  if (!ticket) return '# flow\n\n没有对应的工单/flow。可先用 flow_start 从 open issue 开工（需要 ticketsEnabled + 写门）。'
  let adapter = null
  try {
    const accounts = await (loadAccounts ? loadAccounts() : resolveAccountsWithCli(ctx, config))
    adapter = buildRegistry(accounts, policyOf(config), { fetchImpl }).adapters.find((a) => a.platform === ticket.platform) ?? null
  } catch {}
  const flow = await loadFlow(adapter, ticket)
  const lines = [
    '# flow ' + (flow.ticketId ?? '') + ' · ' + flow.stage,
    '',
    '- issue: ' + (flow.number ? flow.platform + ':' + flow.project + ' #' + flow.number : '(none)') + (flow.issue?.state ? ' · ' + flow.issue.state : ''),
    '- title: ' + flow.title,
    '- ticket: ' + flow.state + ' · trigger ' + (flow.ticket.trigger ?? '?') + ' · attempts ' + (flow.ticket.attempts ?? 0),
    flow.branch ? '- branch: ' + flow.branch + (flow.worktree?.path ? ' · worktree ' + flow.worktree.path : '') : '',
    flow.sessionId ? '- session: ' + flow.sessionId : '',
    flow.ticket.verification
      ? '- verification: ' +
        (flow.ticket.verification.ok ? 'passed' : 'failed') +
        ' · ' +
        flow.ticket.verification.command +
        (flow.ticket.verification.ok ? '' : ' · ' + String(flow.ticket.verification.reason ?? ''))
      : '',
    flow.pr
      ? '- PR #' +
        flow.pr.number +
        ' · ' +
        (flow.pr.state ?? 'state unknown') +
        (flow.pr.isDraft ? ' (draft)' : '') +
        (flow.pr.mergeable != null ? ' · mergeable ' + flow.pr.mergeable : '')
      : '- PR: (none yet)',
    flow.readiness
      ? '- readiness: ' +
        (flow.readiness.ready ? (flow.readiness.uncertain ? 'no known blockers (unknowns present)' : 'ready (advisory)') : 'blocked') +
        (flow.readiness.blockers.length ? ' · blockers: ' + flow.readiness.blockers.join(', ') : '') +
        (flow.readiness.warnings.length ? ' · warnings: ' + flow.readiness.warnings.join(', ') : '')
      : '',
    flow.ticket.cleanup ? '- cleanup: ' + JSON.stringify(flow.ticket.cleanup) : '',
    flow.ticket.error ? '- error: ' + flow.ticket.error : '',
    flow.ticket.warning ? '- warning: ' + flow.ticket.warning : ''
  ].filter(Boolean)
  lines.push('', '## 下一步（建议，不自动执行）', ...flow.nextSteps.map((s) => '- ' + s))
  if (flow.timeline && flow.timeline.length)
    lines.push('', '## Timeline', ...flow.timeline.map((h) => '- ' + String(h.at).slice(0, 19).replace('T', ' ') + ' [' + h.state + '] ' + h.note))
  return lines.join('\n')
}
