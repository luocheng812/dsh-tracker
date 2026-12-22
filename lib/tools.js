/** Model-facing read-only tool: let DSH answer "what issues / PRs need attention?". */
import { policyOf } from './hub.js'
import { buildRegistry } from './hub.js'
import { resolveAccountsWithCli } from './config.js'
import { splitProject } from './routes.js'
import { PlatformError } from './platforms/errors.js'

export const TOOL_NAME = 'project_hub'

const ACTIONS = ['status', 'projects', 'issues', 'issue', 'pulls', 'pull', 'milestones']

/** Static tool metadata: name, description, schema, output renderer. */
export const PROJECT_HUB_TOOL = {
  name: TOOL_NAME,
  description: [
    'Read the Project board: GitHub and Gitee repositories, issues (MR/PR), milestones and pull requests for the configured accounts.',
    'Use action="status" first to see which platforms are connected and whether writes are allowed.',
    'action="projects" lists visible repositories (optional platform); action="issues" lists issues (optional platform/project/state/labels/q/page);',
    'action="issue" reads one issue and its comments (needs platform, project, number); action="pulls" lists pull requests (needs project);',
    'action="pull" reads one PR (description, branches, stats, comments); action="milestones" lists milestones (needs project).',
    'Read-only: this tool never creates or edits anything. Dates and states are returned by the platform adapters.'
  ].join(' '),
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ACTIONS, description: 'Which read to perform: status | projects | issues | issue | pulls | pull | milestones.' },
      platform: { type: 'string', enum: ['github', 'gitee'], description: 'Platform (required for issue/pull; optional filter for projects/issues).' },
      project: { type: 'string', description: 'Repository as owner/repo (required for issues/issue/pulls/pull/milestones).' },
      state: { type: 'string', enum: ['open', 'closed', 'all'], description: 'State filter for issues/pulls/milestones (default: open).' },
      q: { type: 'string', description: 'Optional issue search text (title/body) for action=issues.' },
      labels: { type: 'string', description: 'Optional comma-separated labels filter for action=issues.' },
      assignee: { type: 'string', description: 'Optional assignee login for action=issues.' },
      milestone: { type: 'string', description: 'Optional milestone number/title filter for action=issues.' },
      number: { type: 'string', description: 'Issue or pull request number/id (required for action=issue|pull).' },
      page: { type: 'integer', description: 'Page number (default 1).' },
      limit: { type: 'integer', description: 'Items per page (default 30, max 100).' }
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
export function createProjectHubTool(ctx, config = {}) {
  return {
    ...PROJECT_HUB_TOOL,
    async execute(args, exec) {
      try {
        return await runProjectHub(args, exec, { ctx, config })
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
export async function runProjectHub(args = {}, exec = {}, { ctx, config = {}, loadAccounts, fetchImpl = globalThis.fetch } = {}) {
  const action = String(args?.action ?? '')
  if (!ACTIONS.includes(action)) throw new PlatformError('invalid', `action must be one of: ${ACTIONS.join(', ')}`)
  if (!ctx) throw new PlatformError('unavailable', 'Project board context is unavailable')
  const policy = policyOf(config)
  const accounts = await (loadAccounts ? loadAccounts() : resolveAccountsWithCli(ctx, config))
  const reg = buildRegistry(accounts, policy, { fetchImpl })
  const signal = exec?.signal
  const checkAbort = () => {
    if (signal?.aborted) throw new PlatformError('unavailable', 'cancelled')
  }
  const platform = args?.platform ? String(args.platform) : ''
  const project = args?.project ? String(args.project) : ''

  if (action === 'status') {
    const lines = ['# 项目看板状态', '']
    if (reg.adapters.length === 0) lines.push('未配置任何平台令牌（GitHub / Gitee 均未连接）。在 DSH 设置 → 项目看板 里填入令牌。')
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
      `写操作: ${policy.writeEnabled ? '已开启' : '关闭（只读）'}${policy.dryRun ? ' · dry-run' : ''}${policy.allowRepos.length ? ' · allowRepos: ' + policy.allowRepos.join(', ') : ''}`
    )
    for (const problem of reg.problems) lines.push(`- problem: ${problem.platform || '(all)'} ${problem.code}: ${problem.message}`)
    return lines.join('\n')
  }

  if (action === 'projects') {
    const limit = intArg(args.limit, 50, 1, 100)
    const page = intArg(args.page, 1, 1, 1000)
    const search = String(args.q ?? '').trim()
    if (platform && !reg.platforms.includes(platform)) return `${platform} 平台未配置（没有可用令牌）。在 DSH 设置 → 项目看板 里填入令牌。`
    const targets = platform ? [reg.byPlatform(platform)] : reg.adapters
    if (!targets.length) return '未配置任何平台令牌，没有可读的仓库。可在 DSH 设置 → 项目看板 填入 GitHub / Gitee 令牌。'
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

  if (!platform || !project) throw new PlatformError('invalid', 'platform and project (owner/repo) are required')
  const ref = splitProject(platform, project)
  const adapter = reg.byPlatform(platform)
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
    const number = String(args.number)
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
    const number = String(args.number)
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
    if (pull.webUrl) lines.push('链接: ' + pull.webUrl)
    lines.push('', '## 描述', pull.body ? String(pull.body).slice(0, 6000) : '(空)', '', `## 评论 (${comments?.items?.length ?? 0}${comments?.page?.nextPage ? '+' : ''})`)
    if (comments?.items?.length) for (const c of comments.items) lines.push(`- @${c.author?.login ?? '?'} · ${c.createdAt ?? ''}` + '\n' + String(c.body ?? '').slice(0, 1500))
    else lines.push('(暂无评论)')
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
