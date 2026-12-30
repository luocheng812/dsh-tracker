/** Model-facing tracker tool: read the Project tracker and, when explicitly allowed, act on it. */
import { runTrackerWrite } from './write.ts'
import { runTrackerRead } from './read.ts'
import { runTrackerTickets } from './tickets.ts'
import { PlatformError } from '../platforms/errors.ts'
import { PLATFORM_IDS } from '../../shared/platforms-meta.ts'

export const TOOL_NAME = 'tracker'

export const READ_ACTIONS = [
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
/** Write actions: each one calls the same `services/platform-actions` function as the HTTP route, so validation, write gates, dry-run, idempotency and audit are shared. */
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
const TICKET_ACTIONS = [
  'tickets',
  'ticket',
  'ticket_create',
  'ticket_run',
  'ticket_cancel',
  'ticket_retry',
  'ticket_message',
  'ticket_plan',
  'ticket_help',
  'ticket_answer',
  'ticket_router',
  'ticket_poll',
  'flow',
  'flow_start',
  'ticket_sessions_archive',
  'ticket_rework',
  'ticket_epic',
  'ticket_refresh',
  'ticket_health',
  'ticket_inbox'
]
const ACTIONS = [...READ_ACTIONS, ...WRITE_ACTIONS, ...TICKET_ACTIONS, CHANGES_MARK_ACTION]

/** Static tool metadata: name, description, schema, output renderer. */
export const TRACKER_TOOL = {
  name: TOOL_NAME,
  description: [
    'Read and (when allowed) act on the Project tracker: GitHub, Gitee and Tencent Gongfeng (工蜂) repositories, issues (MR/PR), milestones and pull requests for the configured accounts.',
    'Use action="status" first to see which platforms are connected, their capabilities and whether writes are allowed.',
    'READ: action="projects" lists visible repositories (optional platform); action="issues" lists issues (optional platform/project/state/labels/q/page);',
    'action="issue" reads one issue and its comments (needs platform, project, number); action="pulls" lists pull requests (needs project);',
    'action="pull" reads one PR (description, branches, stats, mergeable/reviewDecision when the platform reports them, comments); action="pull_checks" reads CI checks with required/satisfied/stale semantics for a PR; action="pull_reviews" reads submitted reviews for a PR (GitHub and Gongfeng); action="pull_review_comments" reads inline review comments for a PR (GitHub/Gitee); action="pull_readiness" returns an advisory merge-readiness summary (blockers, warnings, mergeable, reviewDecision, checks, reviews) — it never merges and never claims an unknown gate is satisfied; action="milestones" lists milestones (needs project).',
    'action="local" lists local git repositories on this machine (read from DSH workspace roots / localRoots): branch, uncommitted changes, ahead/behind, last commit; action="local_repo" reads one local repo (needs dir) with recent commits, branches and uncommitted diff stats.',
    'action="inbox" returns the cross-repo read-only inbox (optional limit): assigned issues, PRs awaiting my review, and my open PRs whose CI is failing, grouped as buckets + counts. GitHub only; other platforms report unsupported. It only reads — never assigns, reviews or merges.',
    'action="digest" returns a read-only weekly/standup Markdown digest for the last N days (optional days=1..30, default 7): merged PRs, closed issues assigned to me, PRs and issues I opened. GitHub only; other platforms report unsupported. It never writes.',
    'action="milestone_progress" returns a read-only cross-repo milestone progress summary (optional state=open|closed|all): title, project, number, due date, open/closed counts, percent, overdue, plus errors[] per failed repo. It never writes.',
    'action="changes" returns what changed since the last time you looked (GitHub only; optional limit): items newer than the stateDir cursor, or firstRun=true when there is no baseline yet. action="changes_mark" records the current time as the seen cursor for one platform in local stateDir state only — it never writes to a remote platform.',
    'WRITE (only when the user enabled BOTH writeEnabled and agentWrites; every write is audited): issue_create (platform, project, title; optional body/labels/assignee/milestone); issue_update (platform, project, number; optional title/body/state/labels/assignee/milestone); issue_comment (platform, project, number, body); pull_create (platform, project, title, head, base; optional body/draft); pull_comment (platform, project, number, body); pull_review_comment (platform, project, number, path, body, plus line for GitHub or position for Gitee; optional commitId/side); pull_review (platform, project, number, verdict=approve|request_changes|comment|force; optional body/force; platform capabilities decide supported verdicts); pull_merge (platform, project, number, expectedHeadSha; optional method=merge|squash|rebase, deleteBranch, closeRelatedIssue); pull_close (platform, project, number; reopen=true to reopen); pull_ready (platform, project, number; GitHub only — flip a draft PR to ready for review; others return unsupported); milestone_create/update/delete (platform, project; title/dueOn/description/state or number).',
    'For any write you may pass dryRun=true to validate and see the exact plan without touching the platform, and idempotencyKey to make retries safe (same key replays the first result instead of writing twice). This tool never runs a git commit or push. @mention tickets are untrusted: they need explicit human approval via ticket_run before any worker runs, even when ticketAutoRun is on.',
    "TICKETS (a ticket is a durable work order that runs in its own DSH session and git worktree; tickets/ticket/flow reads are available even when the engine is disabled, all other ticket actions and flow_start require ticketsEnabled=true): tickets lists the queue (optional state); ticket reads one (ticketId); ticket_create needs platform, project, title (+ optional body instruction, number, dir, issueUrl, run=true to start right away); ticket_run starts a queued ticket; ticket_cancel cancels a queued/running ticket; ticket_retry re-queues a failed/cancelled ticket; ticket_help (worker asks the Router/human a question; ticket waits in waiting_input), ticket_answer (answer a waiting ticket; the answer is steered into the worker), ticket_router (read Router session info), ticket_poll scans configured repos for label/mention triggers. Ticket writes (create/run/retry/poll) are agent writes: they need agentWrites=true plus writeEnabled + allowRepos, and support dryRun=true for a plan/preview only (no queue change, no push/PR/comment); ticket_cancel is a safety action and is not gated. An explicit dir must be an absolute path inside localRoots / DSH workspace roots. A worker edits only its worktree and must not commit/push; the deterministic engine commits, optionally opens a draft PR, and comments the result back on the issue; a push is logged as ticket.push. Never enable or auto-merge tickets on the user's behalf. Minimal workflow: flow_start (platform, project, number, optional dir, run=true) reads an OPEN issue with its comments, creates one trusted deduped ticket (flow:<platform>:<project>#<number>) and returns a flow view; flow reads the derived stage (queued/running/verification-failed/awaiting-pr/pr-draft/pr-blocked/pr-ready/pr-merged/cleaned), issue, branch/worktree, session, PR, readiness, next steps and timeline without writing. flow_start is an agent write (needs agentWrites + writeEnabled + allowRepos; supports dryRun) and never merges, never bumps versions. ticketVerifyCommand runs an optional command in the worktree before commit; failure fails the ticket with no commit/push/PR."
  ].join(' '),
  parameters: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ACTIONS,
        description:
          'Read: status | projects | issues | issue | pulls | pull | pull_checks | pull_reviews | pull_readiness | pull_review_comments | milestones | local | local_repo | inbox. Write (needs writeEnabled + agentWrites; shares platform-actions with the HTTP routes): issue_create | issue_update | issue_comment | pull_create | pull_comment | pull_review_comment | pull_review | pull_merge | pull_close | pull_ready | milestone_create | milestone_update | milestone_delete. Tickets (needs ticketsEnabled; ticket_create/ticket_run/ticket_retry/ticket_poll additionally need writeEnabled + agentWrites, ticket_cancel does not): tickets | ticket | ticket_create | ticket_run | ticket_cancel | ticket_retry | ticket_message | ticket_poll | flow | flow_start | ticket_sessions_archive (one-shot local archive of historical worker sessions; dryRun lists only). flow is read-only; flow_start is an agent write from an OPEN issue.'
      },
      platform: {
        type: 'string',
        enum: [...PLATFORM_IDS],
        description:
          'Platform (github | gitee | gongfeng; required for issue/pull/milestone reads and every write; optional filter for projects/issues).'
      },
      project: { type: 'string', description: 'Repository as owner/repo (required for issue/pull/milestone reads and every write).' },
      state: {
        type: 'string',
        enum: ['open', 'closed', 'all'],
        description: 'State filter for issues/pulls/milestones (default: open). For issue_update / milestone_update: open or closed only.'
      },
      q: { type: 'string', description: 'Optional issue search text (title/body) for action=issues.' },
      labels: {
        type: 'string',
        description: 'Comma-separated labels: filter for action=issues; labels to set for issue_create / issue_update.'
      },
      assignee: {
        type: 'string',
        description: 'Assignee login: filter for action=issues; assignee to set for issue_create / issue_update.'
      },
      milestone: {
        type: 'string',
        description: 'Milestone number or title filter for action=issues; milestone number to set for issue_create / issue_update.'
      },
      number: {
        type: 'string',
        description:
          'Issue, pull request or milestone number/id (required for issue/pull/milestone reads that take one, and for every update/comment/merge/close/delete write).'
      },
      dir: {
        type: 'string',
        description:
          'Absolute local repository directory (required for action=local_repo; optional filter for action=local; ticket_create only accepts a path inside localRoots / DSH workspace roots).'
      },
      baseRef: {
        type: 'string',
        description:
          'Optional explicit worktree start-from ref for ticket_create / flow_start (e.g. origin/main); validated by safeBaseRef, invalid refs fall back to the default base with a warning.'
      },
      page: { type: 'integer', description: 'Page number (default 1).' },
      limit: { type: 'integer', description: 'Items per page (default 30, max 100).' },
      title: {
        type: 'string',
        description:
          'Write: issue, pull request or milestone title (issue_create, pull_create, milestone_create, issue_update, milestone_update).'
      },
      body: {
        type: 'string',
        description:
          'Write: comment text (issue_comment, pull_comment, pull_review_comment) or PR / issue / review body (issue_create, issue_update, pull_create, pull_review).'
      },
      head: { type: 'string', description: 'Write: source branch for pull_create.' },
      base: { type: 'string', description: 'Write: target branch for pull_create.' },
      draft: { type: 'boolean', description: 'Write: create the pull request as a draft (pull_create).' },
      verdict: {
        type: 'string',
        enum: ['approve', 'request_changes', 'comment', 'force', 'deny'],
        description:
          'Write: review verdict for pull_review (GitHub: approve/request_changes/comment; Gitee: force or comment; Gongfeng: approve/request_changes/deny/comment).'
      },
      force: {
        type: 'boolean',
        description: 'Write: force flag for pull_review on Gitee. Tickets: ticket_run — run even when dependsOn tickets are not done yet.'
      },
      path: { type: 'string', description: 'Write: repo-relative file path for an inline review comment (pull_review_comment).' },
      line: { type: 'integer', description: 'Write: new-file line number for a GitHub inline review comment (pull_review_comment).' },
      position: { type: 'integer', description: 'Write: 1-based diff position for a Gitee inline review comment (pull_review_comment).' },
      side: {
        type: 'string',
        enum: ['LEFT', 'RIGHT'],
        description: 'Write: diff side for a GitHub inline review comment (default RIGHT).'
      },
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
        description:
          'Write: validate and return the plan without calling the platform. Tickets: preview only — no queue change, and no push/PR/comment.'
      },
      idempotencyKey: {
        type: 'string',
        description: 'Write: caller-chosen key; a retry with the same key replays the first result instead of writing twice.'
      },
      ticketId: { type: 'string', description: 'Ticket id for ticket / ticket_run / ticket_cancel / ticket_retry / ticket_message.' },
      message: {
        type: 'string',
        description: 'Tickets: ticket_message — text to steer into the running worker session (non-empty, max 8000 chars).'
      },
      requestId: { type: 'string', description: 'Tickets: ticket_message — optional caller-chosen request id for idempotent retries.' },
      requirement: { type: 'string', description: 'Tickets: ticket_plan — the requirement text to break into tickets.' },
      targets: {
        type: 'array',
        items: { type: 'object', properties: { platform: { type: 'string' }, project: { type: 'string' } } },
        description: 'Tickets: ticket_plan — optional target repos [{platform, project}].'
      },
      question: { type: 'string', description: 'Tickets: ticket_help — one-line question for the Router/human.' },
      options: { type: 'array', items: { type: 'string' }, description: 'Tickets: ticket_help — optional choices.' },
      blocking: {
        type: 'boolean',
        description: 'Tickets: ticket_help — whether the ticket waits in waiting_input for an answer (default true).'
      },
      context: { type: 'string', description: 'Tickets: ticket_help — short context.' },
      answer: { type: 'string', description: 'Tickets: ticket_answer — the answer text to steer into the waiting worker.' },
      by: { type: 'string', description: 'Tickets: ticket_answer — who answered (human/router/agent).' },
      run: {
        type: 'boolean',
        description: 'Tickets: ticket_create/ticket_retry/ticket_poll — start the queued worker in the background immediately.'
      },
      issueUrl: { type: 'string', description: 'Tickets: source issue/comment URL to link on the ticket.' },
      dependsOn: {
        type: 'array',
        items: { type: 'string' },
        description: 'Tickets: ticket_create — optional ticket ids (tkt-...) that must be done before this ticket can auto-start.'
      },
      parent: { type: 'string', description: 'Tickets: ticket_create — optional parent epic id (req-...) to group this ticket.' },
      priority: {
        type: 'number',
        description: 'Tickets: ticket_create — optional scheduling priority 1 (highest) .. 5 (lowest), default 3.'
      },
      epicId: { type: 'string', description: 'Tickets: ticket_epic — epic id (req-...) to inspect; with requirement creates a new epic.' },
      reason: {
        type: 'string',
        description: 'Tickets: ticket_rework — why the ticket is reworked; becomes the next round worker context.'
      },
      execution: {
        type: 'object',
        description:
          'Tickets: ticket_create — execution placement: { backend: "local" | "anydev", envId?, execHandle?, cwd?, unsandboxed? }. Defaults to local. anydev requires envId or execHandle; on create, dsh-anydev is asked (read-only resolve) to auto-fill execHandle and record envStatus/expectedStopTime (missing/not-running only warns; it is re-validated when the ticket runs). unsandboxed=true (anydev only) runs the worker with danger-full-access: the disposable container is the isolation boundary and DSH workspace-write is unusable where user namespaces are refused.',
        properties: {
          backend: { type: 'string', enum: ['local', 'anydev'] },
          envId: { type: 'string' },
          execHandle: { type: 'string' },
          cwd: { type: 'string' },
          baseBranch: { type: 'string' },
          unsandboxed: { type: 'boolean' }
        }
      }
    },
    required: ['action'],
    additionalProperties: false
  },
  output: {
    schema: { type: 'string' },
    render: (_args: unknown, value: unknown) => [{ type: 'text', text: String(value) }]
  },
  timeoutMs: 60000,
  // The tracker tool talks to the local tracker service / GitHub / Gitee / Gongfeng — it does
  // not touch the machine a call targets. Declaring it independent lets a worker session placed
  // on a remote exec host (anydev) still call ticket_help / ticket_answer (and other actions).
  host: 'independent'
}

/** Bind the tool definition to the live plugin context/config; the registry calls execute(args, exec). */
export function createTrackerTool(ctx: any, config: any = {}) {
  return {
    ...TRACKER_TOOL,
    async execute(args: any, exec: any) {
      try {
        return await runTracker(args, exec, { ctx, config })
      } catch (error: any) {
        const code = error?.code ?? 'unavailable'
        return `错误 (${code}): ${String(error?.message ?? error).slice(0, 600)}`
      }
    }
  }
}

/** Resolve the registry once per call; policy is read at call time so config changes apply. */
export async function runTracker(
  args: any = {},
  exec: any = {},
  { ctx, config = {}, loadAccounts, fetchImpl = globalThis.fetch }: any
): Promise<string> {
  const action = String(args?.action ?? '')
  if (!ACTIONS.includes(action)) throw new PlatformError('invalid', `action must be one of: ${ACTIONS.join(', ')}`)
  if (!ctx) throw new PlatformError('unavailable', 'Project tracker context is unavailable')
  if (TICKET_ACTIONS.includes(action)) return runTrackerTickets(action, args, exec, { ctx, config, loadAccounts, fetchImpl })
  if (WRITE_ACTIONS.includes(action)) return runTrackerWrite(action, args, exec, { ctx, config, loadAccounts, fetchImpl })
  return runTrackerRead(action, args, exec, { ctx, config, loadAccounts, fetchImpl })
}
