/** Write-action helpers for the tracker agent tool: map tool args to the shared HTTP route payloads. */
import { PlatformError } from '../platforms/errors.ts'

/** Split a comma-separated labels string into the array the adapters expect. */
export function labelsArg(value: unknown): string[] | undefined {
  if (Array.isArray(value)) return value.map(String).filter((v) => v.trim())
  if (value === undefined || value === null) return undefined
  const list = String(value)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
  return list.length ? list : undefined
}

/** Convert the milestone arg to the number or null (explicit clearing) the update routes accept. */
export function milestoneArg(value: unknown): number | null | undefined {
  if (value === undefined || value === null) return undefined
  const text = String(value).trim()
  if (!text) return null
  if (text === 'none' || text === 'null') return null
  if (!/^\d+$/.test(text)) throw new PlatformError('invalid', 'milestone must be a milestone number (or "none" to clear it)')
  return Number(text)
}

/** Build the POST body for the shared route that implements a write action. */
export function writePayloadFor(action: string, args: any): { path: string; body: Record<string, any> } {
  const platform = String(args.platform ?? '')
  const project = String(args.project ?? '')
  const common: Record<string, any> = { platform, project }
  if (typeof args.idempotencyKey === 'string' && args.idempotencyKey.trim()) common.idempotencyKey = args.idempotencyKey.trim()
  if (args.dryRun === true) common.dryRun = true
  const number = args.number === undefined || args.number === null ? undefined : String(args.number)

  switch (action) {
    case 'issue_create': {
      const body: Record<string, any> = { ...common, title: args.title, body: args.body }
      const labels = labelsArg(args.labels)
      if (labels) body.labels = labels
      if (args.assignee !== undefined && String(args.assignee).trim()) body.assignee = String(args.assignee).trim()
      const milestone = milestoneArg(args.milestone)
      if (milestone !== undefined && milestone !== null) body.milestone = milestone
      return { path: '/issue/create', body }
    }
    case 'issue_update': {
      const patch: Record<string, any> = {}
      if (args.title !== undefined) patch.title = args.title
      if (args.body !== undefined) patch.body = args.body
      if (args.state !== undefined) patch.state = args.state
      const labels = labelsArg(args.labels)
      if (labels !== undefined) patch.labels = labels
      if (args.assignee !== undefined) patch.assignee = args.assignee
      if (args.milestone !== undefined) patch.milestone = milestoneArg(args.milestone)
      return { path: '/issue/update', body: { ...common, number, patch } }
    }
    case 'issue_comment':
      return { path: '/issue/comment', body: { ...common, number, body: args.body } }
    case 'pull_create':
      return {
        path: '/pull/create',
        body: { ...common, title: args.title, head: args.head, base: args.base, body: args.body, draft: args.draft === true }
      }
    case 'pull_comment':
      return { path: '/pull/comment', body: { ...common, number, body: args.body } }
    case 'pull_review_comment': {
      const body: Record<string, any> = { ...common, number, path: args.path, body: args.body }
      if (args.line !== undefined) body.line = Number(args.line)
      if (args.position !== undefined) body.position = Number(args.position)
      if (args.commitId !== undefined) body.commitId = args.commitId
      if (args.side !== undefined) body.side = args.side
      return { path: '/pull/review-comment', body }
    }
    case 'pull_review':
      return { path: '/pull/review', body: { ...common, number, verdict: args.verdict, body: args.body, force: args.force === true } }
    case 'pull_merge':
      return {
        path: '/pull/merge',
        body: {
          ...common,
          number,
          expectedHeadSha: args.expectedHeadSha,
          method: args.method || 'merge',
          deleteBranch: args.deleteBranch === true,
          closeRelatedIssue: args.closeRelatedIssue === true
        }
      }
    case 'pull_close':
      return { path: '/pull/close', body: { ...common, number, reopen: args.reopen === true } }
    case 'pull_ready':
      return { path: '/pull/ready', body: { ...common, number } }
    case 'milestone_create':
      return {
        path: '/milestone/create',
        body: { ...common, title: args.title, dueOn: args.dueOn, description: args.description, state: args.state }
      }
    case 'milestone_update': {
      const patch: Record<string, any> = {}
      if (args.title !== undefined) patch.title = args.title
      if (args.description !== undefined) patch.description = args.description
      if (args.dueOn !== undefined) patch.dueOn = args.dueOn
      if (args.state !== undefined) patch.state = args.state
      return { path: '/milestone/update', body: { ...common, number, patch } }
    }
    case 'milestone_delete':
      return { path: '/milestone/delete', body: { ...common, number } }
    default:
      throw new PlatformError('invalid', 'unsupported write action: ' + action)
  }
}

/** Render a successful write result as compact Markdown the model can quote back. */
export function writeResultText(action: string, value: any): string {
  if (value && typeof value === 'object' && value.dryRun === true) {
    return [
      '# dry-run · ' + action,
      '',
      '未向平台发送任何写请求（audit 记为 dry_run）。计划:',
      '',
      '```json',
      JSON.stringify(value.plan ?? null, null, 2),
      '```'
    ].join('\n')
  }
  const lines = ['# ' + action + ' · ' + (value?.replayed ? '已重放（幂等命中，未重复写入）' : '已执行'), '']
  if (value && typeof value === 'object') {
    const scalar = (key: string, label: string) => {
      const v = value[key]
      if (v === undefined || v === null || typeof v === 'object') return
      lines.push('- ' + label + ': ' + String(v))
    }
    scalar('number', '编号')
    scalar('id', 'id')
    scalar('title', '标题')
    scalar('state', '状态')
    scalar('webUrl', '链接')
    scalar('htmlUrl', '链接')
    scalar('createdAt', '时间')
    scalar('merged', 'merged')
    scalar('sha', 'sha')
    scalar('branchDeleted', 'branchDeleted')
    scalar('warning', 'warning')
    scalar('deleted', 'deleted')
    const rest = JSON.stringify(value, null, 2)
    lines.push('', '```json', rest.length > 4000 ? rest.slice(0, 4000) + '\n…' : rest, '```')
  } else {
    lines.push(String(value ?? ''))
  }
  return lines.join('\n')
}
