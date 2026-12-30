/** Minimal flow view (#6): one issue keyed ticket + branch/worktree/session/PR/checks, derived without new state. */
import type { PlatformAdapter } from '../../shared/contracts.ts'
/** Structural ticket shape consumed by the flow view (kept here so domain stays free of service imports). */
export interface TicketLike {
  id?: string
  platform?: string
  project?: string
  number?: string | number | null
  title?: string
  state?: string
  trigger?: string
  [key: string]: any
}
import { ticketHost } from './ticket-policy.ts'

export const FLOW_STAGES = [
  'queued',
  'running',
  'waiting_input',
  'verification-failed',
  'awaiting-pr',
  'pr-open',
  'pr-draft',
  'pr-blocked',
  'pr-ready',
  'checks-waiting',
  'checks-failed',
  'pr-merged',
  'cleaned',
  'failed',
  'cancelled',
  'skipped'
]

/** Derive the coarse stage purely from the stored ticket (no network). */
export function stageOfTicket(ticket: any): string {
  if (!ticket) return 'missing'
  if (ticket.state === 'queued') return 'queued'
  if (ticket.state === 'waiting_input') return 'waiting_input'
  if (ticket.state === 'running') return ticket.verification && ticket.verification.ok === false ? 'verification-failed' : 'running'
  if (ticket.state === 'failed') return 'failed'
  if (ticket.state === 'cancelled') return 'cancelled'
  if (ticket.state === 'skipped') return 'skipped'
  if (ticket.state === 'done') {
    if (!ticket.prNumber) return 'awaiting-pr'
    const checksState = String(ticket.checks?.state ?? '')
    if (ticket.checks && ticket.prNumber && ['pending', 'none'].includes(checksState)) return 'checks-waiting'
    if (ticket.checks && ['failure', 'error', 'timeout', 'cancelled'].includes(checksState)) return 'checks-failed'
    if (ticket.cleanup && ticket.cleanup.done === true) return 'cleaned'
    return 'pr-open'
  }
  return String(ticket.state ?? 'unknown')
}

/** Next action hints for a human/agent. Advisory text, never executed automatically. */
export function nextStepsFor(ticket: any, readiness: any = null, pull: any = null): string[] {
  const steps: string[] = []
  if (!ticket) return ['没有对应的 flow/工单：先用 flow_start 从 issue 开工']
  if (ticket.state === 'queued') {
    steps.push(
      ticket.requiresApproval && ticket.approved !== true
        ? '人工确认后用 ticket_run（mention 评论是不可信数据）'
        : '用 ticket_run 启动 worker'
    )
    steps.push('或用 ticket_cancel 取消')
    return steps
  }
  if (ticket.state === 'running') {
    steps.push('等待 worker 结束；用 ticket 或 flow 查看状态/总结')
    steps.push('可随时 ticket_cancel')
    return steps
  }
  if (ticket.state === 'waiting_input') {
    steps.push('worker 正在等待回答：用 ticket_answer（ticketId + answer）回答；若启用 Router，Router 可能自动回答')
    steps.push('用 ticket 查看求助问题与选项；可随时 ticket_cancel')
    return steps
  }
  if (ticket.state === 'failed') {
    if (ticket.verification && ticket.verification.ok === false)
      steps.push('验收命令失败：先修好 ticketVerifyCommand 或代码，再 ticket_retry')
    steps.push('ticket_retry 重新入队（若需要）')
    return steps
  }
  if (ticket.state === 'cancelled' || ticket.state === 'skipped') {
    steps.push('ticket_retry 重新入队')
    return steps
  }
  if (!ticket.prNumber) {
    steps.push('没有 PR：在本地 worktree 查看 diff，人工 push/开 PR；或 ticket_retry 重跑')
    return steps
  }
  if (pull && (pull.state === 'merged' || pull.mergedAt)) {
    steps.push('PR 已合并：确认 issue 已关；清理 worktree/本地分支（ticketCleanup 或手工）')
    return steps
  }
  if (pull && pull.isDraft) steps.push('PR 是 draft：用 pull_ready 转 ready（或界面「标记为可评审」）')
  if (readiness) {
    for (const b of readiness.blockers ?? []) steps.push('阻塞: ' + b)
    if (readiness.ready && readiness.uncertain) steps.push('暂无已知阻塞但有未知项（见 warnings）；核对后由人 pull_merge')
    if (readiness.ready && !readiness.uncertain)
      steps.push('就绪（建议）：人确认后用 pull_merge（expectedHeadSha + squash/merge + deleteBranch）')
  }
  steps.push('合并/清理不会被自动执行：人到 pull_merge 决定')
  return steps
}

/** Build a flow value from a ticket plus optional live PR/readiness/issue data. */
export function buildFlow(
  ticket: any,
  { pull = null, readiness = null, issue = null }: { pull?: any; readiness?: any; issue?: any } = {}
): any {
  const stage =
    pull?.state === 'merged'
      ? 'pr-merged'
      : pull && pull.isDraft
        ? 'pr-draft'
        : readiness
          ? readiness.ready
            ? 'pr-ready'
            : 'pr-blocked'
          : stageOfTicket(ticket)
  return {
    ticketId: ticket?.id ?? null,
    platform: ticket?.platform ?? '',
    project: ticket?.project ?? '',
    number: ticket?.number ?? null,
    title: ticket?.title ?? '',
    state: ticket?.state ?? null,
    stage,
    issue: issue
      ? {
          number: issue.number,
          title: issue.title,
          state: issue.state,
          labels: issue.labels ?? [],
          milestone: issue.milestone ?? null,
          url: issue.webUrl ?? null
        }
      : ticket?.number
        ? { number: ticket.number, url: ticket.issueUrl ?? null }
        : null,
    ticket: {
      trigger: ticket?.trigger,
      author: ticket?.author ?? null,
      attempts: ticket?.attempts ?? 0,
      error: ticket?.error ?? null,
      warning: ticket?.warning ?? null,
      summary: ticket?.summary ?? null,
      changes: ticket?.changes ?? null,
      commits: ticket?.commits ?? null,
      diffStat: ticket?.diffStat ?? null,
      verification: ticket?.verification ?? null,
      cleanup: ticket?.cleanup ?? null,
      workerSandbox: ticket?.workerSandbox ?? null
    },
    branch: ticket?.worktree?.branch ?? null,
    worktree: ticket?.worktree ?? null,
    sessionId: ticket?.sessionId ?? null,
    pr: pull
      ? {
          number: pull.number,
          url: pull.webUrl ?? ticket?.prUrl ?? null,
          state: pull.state,
          isDraft: pull.isDraft === true,
          headSha: pull.head?.sha ?? '',
          mergeable: pull.mergeable ?? null,
          mergeableState: pull.mergeableState ?? null,
          reviewDecision: pull.reviewDecision ?? null
        }
      : ticket?.prNumber
        ? { number: ticket.prNumber, url: ticket.prUrl ?? null, state: null, isDraft: null }
        : null,
    readiness: readiness
      ? {
          ready: readiness.ready === true,
          uncertain: readiness.uncertain === true,
          blockers: readiness.blockers ?? [],
          warnings: readiness.warnings ?? [],
          checks: readiness.checks ?? null,
          reviews: readiness.reviews ?? null,
          unresolvedReviewComments: readiness.unresolvedReviewComments ?? 0
        }
      : null,
    nextSteps: nextStepsFor(ticket, readiness, pull),
    timeline: (ticket?.history ?? []).slice(-30)
  }
}

/** Aggregate a flow gateway value (used by read flow/flow_start views). */
export async function loadFlow(adapter: PlatformAdapter | null | undefined, ticket: TicketLike | null | undefined): Promise<any> {
  if (!ticket) return buildFlow(null)
  let pull: any = null
  let readiness: any = null
  let issue: any = null
  if (adapter) {
    const ref = adapterRef(ticket)
    try {
      issue = ticket.number ? await adapter.getIssue(ref, ticket.number) : null
    } catch {}
    if (ticket.prNumber) {
      try {
        pull = await adapter.getPull(ref, ticket.prNumber)
      } catch {}
      if (pull && typeof adapter.getPullReadiness === 'function') {
        try {
          readiness = await adapter.getPullReadiness(ref, ticket.prNumber)
        } catch {}
      }
    }
  }
  return buildFlow(ticket, { pull, readiness, issue })
}

/** Resolve the host from platform metadata (never a hardcoded github.com) when the ticket has none. */
export function adapterRef(ticket: TicketLike): { platform: string; host: string; path: string; id: string } {
  const platform = String(ticket.platform ?? '')
  const project = String(ticket.project ?? '')
  return {
    platform,
    host: ticketHost(platform, typeof ticket.host === 'string' ? ticket.host : null),
    path: project,
    id: project
  }
}
