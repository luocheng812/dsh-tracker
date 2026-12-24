/**
 * Shared remote-platform write operations. The HTTP routes, the tracker tool and the ticket
 * engine all call these functions, so validation, write gates (writeEnabled/allowRepos),
 * dryRun, idempotency and audit live in ONE place. No layer needs the HTTP layer to write.
 */
import { PlatformError } from '../platforms/errors.ts'
import { pathId, splitProject } from './project.ts'
import type { WriteGateway } from './writegateway.ts'

export interface PlatformActionDeps {
  registry: () => Promise<any>
  gateway: WriteGateway
}

function oneOf(platform: unknown, project: unknown): [string, string] {
  if (!platform || !project) throw new PlatformError('invalid', 'platform and project are required')
  return [String(platform), String(project)]
}
function need(value: unknown, message: string): void {
  if (value === undefined || value === null || value === '') throw new PlatformError('invalid', message)
}

export async function createPullAction(deps: PlatformActionDeps, body: any): Promise<any> {
  const [platform, project] = oneOf(body?.platform, body?.project)
  deps.gateway.assertWriteAllowed(platform, project)
  const { title, head, base } = body ?? {}
  if (!title || !head || !base) throw new PlatformError('invalid', 'title, head and base are required')
  if (!String(title).trim() || !String(head).trim() || !String(base).trim()) {
    throw new PlatformError('invalid', 'title, head and base must be non-empty')
  }
  const adapter = (await deps.registry()).byPlatform(platform)
  const ref = splitProject(platform, project)
  const input = {
    title: String(title).trim(),
    head: String(head).trim(),
    base: String(base).trim(),
    body: body.body,
    draft: body.draft === true
  }
  return deps.gateway.performWrite({
    action: 'pull.create',
    platform,
    project,
    body,
    plan: { action: 'pull.create', platform, project, title: input.title, head: input.head, base: input.base, draft: input.draft },
    run: () => adapter.createPull(ref, input)
  })
}

export async function commentOnIssueAction(deps: PlatformActionDeps, body: any): Promise<any> {
  const [platform, project] = oneOf(body?.platform, body?.project)
  need(body?.number, 'platform, project and number are required')
  if (!body.body) throw new PlatformError('invalid', 'comment body is required')
  deps.gateway.assertWriteAllowed(platform, project)
  const adapter = (await deps.registry()).byPlatform(platform)
  // Issue numbers are interpolated into upstream URL paths: apply the same bounded-id rule.
  const id = pathId(body.number)
  const text = String(body.body)
  return deps.gateway.performWrite({
    action: 'issue.comment',
    platform,
    project,
    number: id,
    body,
    plan: { action: 'issue.comment', platform, project, number: id, bodyLength: text.length },
    run: () => adapter.commentOnIssue(splitProject(platform, project), id, text)
  })
}

export async function createIssueAction(deps: PlatformActionDeps, body: any): Promise<any> {
  const [platform, project] = oneOf(body?.platform, body?.project)
  deps.gateway.assertWriteAllowed(platform, project)
  if (!String(body.title ?? '').trim()) throw new PlatformError('invalid', 'title is required to create an issue')
  const adapter = (await deps.registry()).byPlatform(platform)
  const ref = splitProject(platform, project)
  const input = {
    title: String(body.title).trim(),
    body: body.body,
    labels: body.labels,
    assignee: body.assignee,
    milestone: body.milestone
  }
  return deps.gateway.performWrite({
    action: 'issue.create',
    platform,
    project,
    body,
    plan: {
      action: 'issue.create',
      platform,
      project,
      title: input.title,
      labels: input.labels ?? null,
      assignee: input.assignee ?? null,
      milestone: input.milestone ?? null
    },
    run: () => adapter.createIssue(ref, input)
  })
}

export async function updateIssueAction(deps: PlatformActionDeps, body: any): Promise<any> {
  const [platform, project] = oneOf(body?.platform, body?.project)
  need(body?.number, 'platform, project and number are required')
  deps.gateway.assertWriteAllowed(platform, project)
  const patch = body.patch ?? {}
  if (patch.title !== undefined && !String(patch.title ?? '').trim()) throw new PlatformError('invalid', 'issue title cannot be empty')
  const adapter = (await deps.registry()).byPlatform(platform)
  const id = pathId(body.number)
  return deps.gateway.performWrite({
    action: 'issue.update',
    platform,
    project,
    number: id,
    body,
    plan: { action: 'issue.update', platform, project, number: id, patch },
    run: () => adapter.updateIssue(splitProject(platform, project), id, patch)
  })
}

export async function createMilestoneAction(deps: PlatformActionDeps, body: any): Promise<any> {
  const [platform, project] = oneOf(body?.platform, body?.project)
  deps.gateway.assertWriteAllowed(platform, project)
  if (!String(body.title ?? '').trim()) throw new PlatformError('invalid', 'title is required to create a milestone')
  const adapter = (await deps.registry()).byPlatform(platform)
  const ref = splitProject(platform, project)
  const input = { title: String(body.title).trim(), dueOn: body.dueOn, description: body.description, state: body.state }
  return deps.gateway.performWrite({
    action: 'milestone.create',
    platform,
    project,
    body,
    plan: { action: 'milestone.create', platform, project, title: input.title, dueOn: input.dueOn ?? null },
    run: () => adapter.createMilestone(ref, input)
  })
}

export async function updateMilestoneAction(deps: PlatformActionDeps, body: any): Promise<any> {
  const [platform, project] = oneOf(body?.platform, body?.project)
  need(body?.number, 'platform, project and number are required')
  deps.gateway.assertWriteAllowed(platform, project)
  const patch = body.patch ?? {}
  if (patch.title !== undefined && !String(patch.title ?? '').trim()) throw new PlatformError('invalid', 'milestone title cannot be empty')
  const adapter = (await deps.registry()).byPlatform(platform)
  const id = pathId(body.number)
  return deps.gateway.performWrite({
    action: 'milestone.update',
    platform,
    project,
    number: id,
    body,
    plan: { action: 'milestone.update', platform, project, number: id, patch },
    run: () => adapter.updateMilestone(splitProject(platform, project), id, patch)
  })
}

export async function deleteMilestoneAction(deps: PlatformActionDeps, body: any): Promise<any> {
  const [platform, project] = oneOf(body?.platform, body?.project)
  need(body?.number, 'platform, project and number are required')
  deps.gateway.assertWriteAllowed(platform, project)
  const adapter = (await deps.registry()).byPlatform(platform)
  const id = pathId(body.number)
  return deps.gateway.performWrite({
    action: 'milestone.delete',
    platform,
    project,
    number: id,
    body,
    plan: { action: 'milestone.delete', platform, project, number: id },
    run: () => adapter.deleteMilestone(splitProject(platform, project), id).then(() => ({ deleted: true }))
  })
}

export async function commentOnPullAction(deps: PlatformActionDeps, body: any): Promise<any> {
  const [platform, project] = oneOf(body?.platform, body?.project)
  need(body?.number, 'platform, project and number are required')
  if (!body.body) throw new PlatformError('invalid', 'comment body is required')
  deps.gateway.assertWriteAllowed(platform, project)
  const adapter = (await deps.registry()).byPlatform(platform)
  const id = pathId(body.number)
  const text = String(body.body)
  return deps.gateway.performWrite({
    action: 'pull.comment',
    platform,
    project,
    number: id,
    body,
    plan: { action: 'pull.comment', platform, project, number: id, bodyLength: text.length },
    run: () => adapter.commentOnPull(splitProject(platform, project), id, text)
  })
}

export async function createReviewCommentAction(deps: PlatformActionDeps, body: any): Promise<any> {
  const [platform, project] = oneOf(body?.platform, body?.project)
  need(body?.number, 'platform, project and number are required')
  deps.gateway.assertWriteAllowed(platform, project)
  const adapter = (await deps.registry()).byPlatform(platform)
  if (typeof adapter.createReviewComment !== 'function')
    throw new PlatformError('unsupported', platform + ' does not support inline review comments')
  const id = pathId(body.number)
  const pathName = String(body.path ?? '').trim()
  if (!pathName) throw new PlatformError('invalid', 'path is required for an inline review comment')
  const text = String(body.body ?? '')
  if (!text.trim()) throw new PlatformError('invalid', 'review comment body is required')
  const line = Number(body.line)
  const position = Number(body.position)
  const hasLine = Number.isFinite(line) && line >= 1
  const hasPosition = Number.isFinite(position) && position >= 1
  if (!hasLine && !hasPosition) {
    throw new PlatformError('invalid', 'line (new-file line number) or position (diff position, 1-based) is required for an inline comment')
  }
  const input: Record<string, unknown> = {
    body: text,
    path: pathName,
    ...(hasLine ? { line, side: body.side === 'LEFT' ? 'LEFT' : 'RIGHT' } : {}),
    ...(hasPosition ? { position } : {}),
    ...(body.commitId ? { commitId: body.commitId } : {})
  }
  return deps.gateway.performWrite({
    action: 'pull.reviewComment',
    platform,
    project,
    number: id,
    body,
    plan: { action: 'pull.reviewComment', platform, project, number: id, path: pathName, ...(hasPosition ? { position } : { line }) },
    run: () => adapter.createReviewComment(splitProject(platform, project), id, input)
  })
}

export async function submitReviewAction(deps: PlatformActionDeps, body: any): Promise<any> {
  const [platform, project] = oneOf(body?.platform, body?.project)
  need(body?.number, 'platform, project and number are required')
  deps.gateway.assertWriteAllowed(platform, project)
  const adapter = (await deps.registry()).byPlatform(platform)
  const id = pathId(body.number)
  const extra = { body: body.body ?? '', force: body.force === true }
  return deps.gateway.performWrite({
    action: 'pull.review',
    platform,
    project,
    number: id,
    body,
    plan: { action: 'pull.review', platform, project, number: id, verdict: body.verdict ?? null },
    run: () => adapter.submitReview(splitProject(platform, project), id, body.verdict, extra)
  })
}

export async function mergePullAction(deps: PlatformActionDeps, body: any, policyAllowsRepo: (repo: string) => boolean): Promise<any> {
  const [platform, project] = oneOf(body?.platform, body?.project)
  need(body?.number, 'platform, project and number are required')
  deps.gateway.assertWriteAllowed(platform, project)
  const adapter = (await deps.registry()).byPlatform(platform)
  const id = pathId(body.number)
  return deps.gateway.performWrite({
    action: 'pull.merge',
    platform,
    project,
    number: id,
    body,
    plan: {
      action: 'pull.merge',
      platform,
      project,
      number: id,
      method: body.method || 'merge',
      expectedHeadSha: body.expectedHeadSha ? 'present' : null,
      deleteBranch: body.deleteBranch === true
    },
    run: () =>
      adapter.mergePull(splitProject(platform, project), id, {
        method: body.method || 'merge',
        expectedHeadSha: body.expectedHeadSha,
        deleteBranch: body.deleteBranch === true,
        closeRelatedIssue: body.closeRelatedIssue === true,
        canDeleteRepo: policyAllowsRepo
      })
  })
}

export async function closePullAction(deps: PlatformActionDeps, body: any): Promise<any> {
  const [platform, project] = oneOf(body?.platform, body?.project)
  need(body?.number, 'platform, project and number are required')
  deps.gateway.assertWriteAllowed(platform, project)
  const adapter = (await deps.registry()).byPlatform(platform)
  const id = pathId(body.number)
  return deps.gateway.performWrite({
    action: body.reopen ? 'pull.reopen' : 'pull.close',
    platform,
    project,
    number: id,
    body,
    plan: { action: body.reopen ? 'pull.reopen' : 'pull.close', platform, project, number: id },
    run: () =>
      body.reopen ? adapter.reopenPull(splitProject(platform, project), id) : adapter.closePull(splitProject(platform, project), id)
  })
}

export async function markPullReadyAction(deps: PlatformActionDeps, body: any): Promise<any> {
  const [platform, project] = oneOf(body?.platform, body?.project)
  need(body?.number, 'platform, project and number are required')
  deps.gateway.assertWriteAllowed(platform, project)
  const adapter = (await deps.registry()).byPlatform(platform)
  if (typeof adapter.markPullReady !== 'function') {
    throw new PlatformError('unsupported', 'marking a draft pull request ready is not supported on ' + platform, { platform })
  }
  const id = pathId(body.number)
  return deps.gateway.performWrite({
    action: 'pull.ready',
    platform,
    project,
    number: id,
    body,
    plan: { action: 'pull.ready', platform, project, number: id },
    run: () => adapter.markPullReady!(splitProject(platform, project), id)
  })
}
