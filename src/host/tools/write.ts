/** Write actions: call the shared platform-action services with the agentWrites gate and actor attribution. */
import { policyOf, buildRegistry } from '../services/policy.ts'
import { resolveAccountsWithCli } from '../services/config.ts'
import { createWriteGateway, runAsAgent } from '../services/writegateway.ts'
import { writePayloadFor, writeResultText } from './toolwrite.ts'
import { PlatformError } from '../platforms/errors.ts'
import {
  closePullAction,
  commentOnIssueAction,
  commentOnPullAction,
  createIssueAction,
  createMilestoneAction,
  createPullAction,
  createReviewCommentAction,
  deleteMilestoneAction,
  markPullReadyAction,
  mergePullAction,
  submitReviewAction,
  updateIssueAction,
  updateMilestoneAction
} from '../services/platform-actions.ts'

export async function runTrackerWrite(
  action: string,
  args: any,
  exec: any,
  { ctx, config = {}, loadAccounts, fetchImpl = globalThis.fetch }: any
): Promise<string> {
  const policy = policyOf(config)
  if (!policy.agentWrites) {
    throw new PlatformError(
      'forbidden',
      'agent writes are disabled: set agentWrites=true in the dsh-tracker config (DSH 设置 → 项目追踪 → 允许 DSH agent 通过 tracker 写操作) to let the agent use write actions. Until then use read actions only, or ask the user to make the change in the Project tracker UI.'
    )
  }
  const { body } = writePayloadFor(action, args)
  const gateway = createWriteGateway({ ctx, config, policy })
  const registry = async () =>
    buildRegistry(await (loadAccounts ? loadAccounts() : resolveAccountsWithCli(ctx, config)), policy, { fetchImpl })
  const deps = { registry, gateway }
  const actor = { agent: exec?.agent?.id ? String(exec.agent.id) : undefined, callId: exec?.callId ? String(exec.callId) : undefined }
  const canDelete = (repo: string) => policy.allowRepos.length === 0 || policy.allowRepos.includes(repo)
  let value: any
  try {
    value = await runAsAgent(actor, async () => {
      switch (action) {
        case 'issue_create':
          return createIssueAction(deps, body)
        case 'issue_update':
          return updateIssueAction(deps, body)
        case 'issue_comment':
          return commentOnIssueAction(deps, body)
        case 'pull_create':
          return createPullAction(deps, body)
        case 'pull_comment':
          return commentOnPullAction(deps, body)
        case 'pull_review_comment':
          return createReviewCommentAction(deps, body)
        case 'pull_review':
          return submitReviewAction(deps, body)
        case 'pull_merge':
          return mergePullAction(deps, body, canDelete)
        case 'pull_close':
          return closePullAction(deps, body)
        case 'pull_ready':
          return markPullReadyAction(deps, body)
        case 'milestone_create':
          return createMilestoneAction(deps, body)
        case 'milestone_update':
          return updateMilestoneAction(deps, body)
        case 'milestone_delete':
          return deleteMilestoneAction(deps, body)
        default:
          throw new PlatformError('unsupported', 'no service implements ' + action)
      }
    })
  } catch (error: any) {
    throw error instanceof PlatformError ? error : new PlatformError('unavailable', String(error?.message ?? error).slice(0, 300))
  }
  return writeResultText(action, value)
}
