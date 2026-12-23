/** Model-facing read-only tool: let DSH answer "what issues / PRs need attention?". */
import { policyOf } from './hub.js'
import { buildRegistry } from './hub.js'
import { resolveAccountsWithCli } from './config.js'
import { splitProject } from './routes.js'
import { PlatformError } from './platforms/errors.js'
import { readRepoDetail, scanRepos } from './localgit.js'

export const TOOL_NAME = 'project_hub'

const ACTIONS = ['status', 'projects', 'issues', 'issue', 'pulls', 'pull', 'pull_checks', 'pull_review_comments', 'milestones', 'local', 'local_repo']

/** Static tool metadata: name, description, schema, output renderer. */
export const PROJECT_HUB_TOOL = {
  name: TOOL_NAME,
  description: [
    'Read the Project board: GitHub and Gitee repositories, issues (MR/PR), milestones and pull requests for the configured accounts.',
    'Use action="status" first to see which platforms are connected and whether writes are allowed.',
    'action="projects" lists visible repositories (optional platform); action="issues" lists issues (optional platform/project/state/labels/q/page);',
    'action="issue" reads one issue and its comments (needs platform, project, number); action="pulls" lists pull requests (needs project);',
    'action="pull" reads one PR (description, branches, stats, comments); action="pull_checks" reads CI checks for a PR; action="pull_review_comments" reads inline review comments for a PR; action="milestones" lists milestones (needs project).',
    'action="local" lists local git repositories on this machine (read from DSH workspace roots / localRoots): branch, uncommitted changes, ahead/behind, last commit; action="local_repo" reads one local repo (needs dir) with recent commits, branches and uncommitted diff stats. Read-only: this tool never creates or edits anything, never runs a git write command.'
  ].join(' '),
  parameters: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ACTIONS,
        description: 'Which read to perform: status | projects | issues | issue | pulls | pull | pull_checks | pull_review_comments | milestones | local | local_repo.'
      },
      platform: { type: 'string', enum: ['github', 'gitee'], description: 'Platform (required for issue/pull; optional filter for projects/issues).' },
      project: { type: 'string', description: 'Repository as owner/repo (required for issues/issue/pulls/pull/milestones).' },
      state: { type: 'string', enum: ['open', 'closed', 'all'], description: 'State filter for issues/pulls/milestones (default: open).' },
      q: { type: 'string', description: 'Optional issue search text (title/body) for action=issues.' },
      labels: { type: 'string', description: 'Optional comma-separated labels filter for action=issues.' },
      assignee: { type: 'string', description: 'Optional assignee login for action=issues.' },
      milestone: { type: 'string', description: 'Optional milestone number/title filter for action=issues.' },
      number: { type: 'string', description: 'Issue or pull request number/id (required for action=issue|pull).' },
      dir: { type: 'string', description: 'Absolute local repository directory (required for action=local_repo; optional filter for action=local).' },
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
        `未提交: ${repo.changed.length} 项`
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
    const snapshot = await scanRepos(ctx, config)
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
      `未提交 ${snapshot.counts.dirty} · 未推送 ${snapshot.counts.ahead} · 无上游 ${snapshot.counts.noUpstream} · 无提交 ${snapshot.counts.noCommits}`,
      ''
    ]
    for (const r of repos) {
      const flags = []
      if (r.changed.length) flags.push(`dirty:${r.changed.length}`)
      if (r.ahead) flags.push(`ahead:${r.ahead}`)
      if (r.behind) flags.push(`behind:${r.behind}`)
      if (!r.upstream) flags.push('no-upstream')
      if (!r.hasCommits) flags.push('no-commits')
      lines.push(`- ${r.name} · ${r.branch} · ${flags.length ? flags.join(' ') : 'clean'} · ${r.lastCommit.date || '-'} · ${r.dir}`)
    }
    return lines.join('\n')
  }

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
      `写操作: ${policy.writeEnabled ? '已开启' : '关闭（只读）'}${policy.dryRun ? ' · dry-run' : ''}${policy.allowRepos.length ? ' · allowRepos: ' + policy.allowRepos.join(', ') : ' · allowRepos: 不限（全部可写）'}`,
      `改配置: DSH 设置 →「项目看板」→ 可写策略（writeEnabled / allowRepos）或 profile 的 cordis.patch.yml`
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

  if (action === 'pull_checks') {
    if (!args.number) throw new PlatformError('invalid', 'number is required for action=pull_checks')
    checkAbort()
    const number = String(args.number)
    if (typeof adapter.getPullChecks !== 'function') throw new PlatformError('unsupported', platform + ' does not report pull request checks')
    const value = await adapter.getPullChecks(ref, number)
    const lines = [`# ${platform} ${ref.path} !${number} · CI checks`, '', `状态: ${value.state} · head ${value.sha || '(none)'} · ${value.checks.length} 项`, '']
    if (!value.checks.length) lines.push('没有检查项。')
    for (const c of value.checks) lines.push(`- [${c.conclusion || c.status || '?'}] ${c.name}` + (c.url ? ' · ' + c.url : ''))
    return lines.join('\n')
  }

  if (action === 'pull_review_comments') {
    if (!args.number) throw new PlatformError('invalid', 'number is required for action=pull_review_comments')
    checkAbort()
    const number = String(args.number)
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
