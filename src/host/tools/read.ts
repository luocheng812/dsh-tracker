/** Read-only tracker tool actions: status, projects, issues, pulls, milestones, local repos, inbox, changes, summaries. */
import { policyOf, buildRegistry } from '../services/policy.ts'
import { resolveAccountsWithCli } from '../services/config.ts'
import { splitProject } from '../services/project.ts'
import { PlatformError } from '../platforms/errors.ts'
import { readRepoDetail, scanRepos } from '../services/localgit.ts'
import { applyAttention, attentionPolicy, withAttention } from '../domain/attention.ts'
import { buildInbox, renderInbox } from '../domain/inbox.ts'
import { collectChanges, markLastSeen, readLastSeen, renderChanges } from '../services/lastseen.ts'
import { collectMilestoneSummary, renderMilestoneSummary } from '../domain/milestone-summary.ts'
import { collectDigest, renderDigest } from '../domain/digest.ts'
import { ticketPolicy } from '../services/tickets.ts'
import { PLATFORM_IDS } from '../../shared/platforms-meta.ts'
import type { PlatformAdapter } from '../../shared/contracts.ts'

export function intArg(value: unknown, fallback: number, min: number, max: number): number {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.floor(n)))
}

// Same bounded-id rule the HTTP routes use: number is interpolated into upstream URL paths.
export function plainId(value: unknown, name = 'number'): string {
  const text = String(value ?? '').trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(text))
    throw new PlatformError('invalid', `${name} must be a plain id (letters, digits, _ or -)`)
  return text
}

export function stateArg(value: unknown): string {
  const state = String(value ?? 'open')
  if (!['open', 'closed', 'all'].includes(state)) throw new PlatformError('invalid', 'state must be open, closed or all')
  return state
}

function lineOfIssue(issue: any): string {
  const labels = Array.isArray(issue.labels) ? issue.labels.map((l: any) => (typeof l === 'string' ? l : l?.name)).filter(Boolean) : []
  const author = issue.author?.login ? '@' + issue.author.login : ''
  return `- #${issue.number} [${issue.state}${issue.stateReason ? '/' + issue.stateReason : ''}] ${issue.title}${labels.length ? ' · ' + labels.map((l: string) => '`' + l + '`').join(' ') : ''}${author ? ' · ' + author : ''}${issue.updatedAt ? ' · ' + issue.updatedAt.slice(0, 10) : ''}`
}

function lineOfPull(pull: any): string {
  return `- #${pull.number} [${pull.state === 'merged' ? 'merged' : pull.isDraft ? 'draft' : pull.state}] ${pull.title} · ${pull.head?.ref ?? '?'} → ${pull.base?.ref ?? '?'}${pull.author?.login ? ' · @' + pull.author.login : ''}${pull.updatedAt ? ' · ' + pull.updatedAt.slice(0, 10) : ''}`
}

function lineOfMilestone(ms: any): string {
  const progress =
    ms.openIssues !== null || ms.closedIssues !== null
      ? ` · ${ms.closedIssues ?? 0}/${(ms.closedIssues ?? 0) + (ms.openIssues ?? 0)} closed`
      : ''
  return `- #${ms.number} [${ms.state}] ${ms.title}${ms.dueOn ? ' · due ' + String(ms.dueOn).slice(0, 10) : ''}${progress}`
}

/** Resolve the registry once per call; policy is read at call time so config changes apply. */
export async function runTrackerRead(
  action: string,
  args: any,
  exec: any,
  deps: { ctx: any; config: any; loadAccounts?: any; fetchImpl?: typeof fetch }
): Promise<string> {
  const { ctx, config = {}, loadAccounts, fetchImpl = globalThis.fetch } = deps
  const policy = policyOf(config)
  // Local actions, ticket actions and writes never use reg here: resolving accounts can
  // synchronously run the GitHub CLI (gh auth token, up to 8s per candidate) and should
  // not delay read-only local inspection or queue management.
  let reg: any = null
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
    if (!PLATFORM_IDS.includes(platform as any)) throw new PlatformError('invalid', 'platform must be one of: ' + PLATFORM_IDS.join(', '))
    const reg = await registry()
    if (action === 'changes_mark') {
      if (!reg.adapters.some((a: PlatformAdapter) => a.platform === platform))
        throw new PlatformError('invalid', platform + ' is not connected')
      const at = new Date().toISOString()
      const saved = await markLastSeen(ctx, config, { at, platforms: [platform] })
      return (
        '已记录 lastSeen 游标（本地 stateDir，仅此平台）：' +
        platform +
        ' = ' +
        saved.platforms[platform] +
        '\n下一次 action=changes 只会返回此后更新/新建的条目。'
      )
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
    const items: any[] = []
    const errors: any[] = [...reg.problems]
    for (const adapter of reg.adapters) {
      checkAbort()
      if (typeof adapter.listInbox !== 'function') {
        errors.push({
          platform: adapter.platform,
          bucket: 'all',
          code: 'unsupported',
          message: adapter.platform + ' does not provide a cross-repo inbox'
        })
        continue
      }
      try {
        const result = await adapter.listInbox({ limit })
        for (const bucket of Object.keys(result.pages ?? {})) items.push(...(result.pages[bucket] ?? []))
        for (const error of result.errors ?? []) errors.push({ platform: adapter.platform, ...error })
      } catch (error: any) {
        errors.push({
          platform: adapter.platform,
          bucket: 'all',
          code: String(error?.code ?? 'unavailable'),
          message: String(error?.message ?? error).slice(0, 300)
        })
      }
    }
    return renderInbox(buildInbox({ items, errors }))
  }

  if (action === 'local' || action === 'local_repo') {
    checkAbort()
    if (action === 'local_repo') {
      if (!args.dir) throw new PlatformError('invalid', 'dir (an absolute local repository path) is required for action=local_repo')
      const snapshot = await scanRepos(ctx, config)
      const repo: any = snapshot.repos.find((r: any) => r.dir === String(args.dir))
      if (!repo)
        throw new PlatformError('not_found', 'local repository not found in the configured roots: ' + String(args.dir).slice(0, 200))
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
    const repos = snapshot.repos.filter(
      (r: any) => (!dirFilter || r.dir === dirFilter) && (!q || r.name.toLowerCase().includes(q) || r.dir.toLowerCase().includes(q))
    )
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
      const flags: string[] = []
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
    if (reg.adapters.length === 0) lines.push('未配置任何平台令牌（GitHub / Gitee / 工蜂均未连接）。在 DSH 设置 → 项目追踪 里填入令牌。')
    for (const adapter of reg.adapters) {
      try {
        const user = await adapter.verifyAuth()
        lines.push(
          `- ${adapter.platform}: 已连接 @${user.login}${user.name ? ' (' + user.name + ')' : ''} · host ${adapter.host ?? adapter.platform}`
        )
      } catch (error: any) {
        lines.push(`- ${adapter.platform}: 认证失败 (${error?.code ?? 'unavailable'}) ${String(error?.message ?? error).slice(0, 200)}`)
      }
    }
    lines.push(
      '',
      `写操作: ${policy.writeEnabled ? '已开启' : '关闭（只读）'}${policy.dryRun ? ' · dry-run' : ''}${policy.allowRepos.length ? ' · allowRepos: ' + policy.allowRepos.join(', ') : ' · allowRepos: 未配置（全部拒绝写）'}`,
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
    if (!targets.length) return '未配置任何平台令牌，没有可读的仓库。可在 DSH 设置 → 项目追踪 填入 GitHub / Gitee / 工蜂令牌。'
    const lines = ['# 可见仓库', '']
    let hasMore = false
    for (const adapter of targets) {
      checkAbort()
      try {
        const pageResult = await adapter.listProjects({ page, limit, search })
        if (pageResult.page?.nextPage) hasMore = true
        lines.push(`## ${adapter.platform} (${pageResult.items.length})`)
        for (const repo of pageResult.items)
          lines.push(
            `- ${repo.path}${repo.private ? ' (private)' : ''}${repo.description ? ' — ' + String(repo.description).slice(0, 100) : ''}`
          )
        if (!pageResult.items.length) lines.push('(无)')
      } catch (error: any) {
        lines.push(`## ${adapter.platform}: 读取失败 (${error?.code ?? 'unavailable'}) ${String(error?.message ?? error).slice(0, 200)}`)
      }
    }
    if (reg.problems.length) for (const p of reg.problems) lines.push(`- problem: ${p.platform} ${p.code}: ${p.message}`)
    if (hasMore) lines.push('', `还有下一页：传 page=${page + 1}`)
    return lines.join('\n')
  }

  if (!platform || !project) throw new PlatformError('invalid', 'platform and project (owner/repo) are required')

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
    if (result.page?.nextPage)
      lines.push(`还有下一页：传 page=${result.page.nextPage}${result.page.total ? `（共约 ${result.page.total} 条）` : ''}`)
    return lines.join('\n')
  }

  if (action === 'issue') {
    if (!args.number) throw new PlatformError('invalid', 'number is required for action=issue')
    checkAbort()
    const number = plainId(args.number, 'number')
    const issue = await adapter.getIssue(ref, number)
    const comments = adapter.listIssueComments
      ? await adapter.listIssueComments(ref, number, { page: 1, limit: 30 }).catch(() => null)
      : null
    const lines = [
      `# ${platform} ${ref.path} #${issue.number} · ${issue.title}`,
      '',
      `状态: ${issue.state}${issue.stateReason ? ' (' + issue.stateReason + ')' : ''} · 作者: ${issue.author?.login ?? '?'} · 更新: ${issue.updatedAt ?? '?'}`
    ]
    if (issue.labels?.length) lines.push('标签: ' + issue.labels.map((l: any) => (typeof l === 'string' ? l : l.name)).join(', '))
    if (issue.assignees?.length) lines.push('负责人: ' + issue.assignees.map((a: any) => a.login ?? a).join(', '))
    if (issue.milestone) lines.push(`Milestone: #${issue.milestone.number} ${issue.milestone.title}`)
    if (issue.webUrl) lines.push('链接: ' + issue.webUrl)
    lines.push(
      '',
      '## 正文',
      issue.body ? String(issue.body).slice(0, 6000) : '(空)',
      '',
      `## 评论 (${comments?.items?.length ?? 0}${comments?.page?.nextPage ? '+' : ''})`
    )
    if (comments?.items?.length)
      for (const c of comments.items)
        lines.push(`- @${c.author?.login ?? '?'} · ${c.createdAt ?? ''}` + '\n' + String(c.body ?? '').slice(0, 1500))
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
    lines.push(
      '',
      '## 描述',
      pull.body ? String(pull.body).slice(0, 6000) : '(空)',
      '',
      `## 评论 (${comments?.items?.length ?? 0}${comments?.page?.nextPage ? '+' : ''})`
    )
    if (comments?.items?.length)
      for (const c of comments.items)
        lines.push(`- @${c.author?.login ?? '?'} · ${c.createdAt ?? ''}` + '\n' + String(c.body ?? '').slice(0, 1500))
    else lines.push('(暂无评论)')
    return lines.join('\n')
  }

  if (action === 'pull_checks') {
    if (!args.number) throw new PlatformError('invalid', 'number is required for action=pull_checks')
    checkAbort()
    const number = plainId(args.number, 'number')
    if (typeof adapter.getPullChecks !== 'function')
      throw new PlatformError('unsupported', platform + ' does not report pull request checks')
    const pull = await adapter.getPull(ref, number).catch(() => null)
    const value = await adapter.getPullChecks(ref, number)
    if (pull && pull.head?.sha && value.sha && pull.head.sha !== value.sha) {
      value.stale = true
      value.satisfied = false
    }
    const lines = [
      `# ${platform} ${ref.path} !${number} · CI checks`,
      '',
      `状态: ${value.state} · head ${value.sha || '(none)'} · ${value.checks.length} 项` +
        (value.stale ? ' · STALE（与 PR head 不一致）' : ''),
      ''
    ]
    lines.push(`满足: ${value.satisfied === true ? '是' : '否'}${value.state === 'none' ? '（state=none：无检查不等于通过）' : ''}`)
    if (value.requiredKnown === false) lines.push('必需检查: 未知（无法读取分支保护规则，或仓库没有保护）')
    else
      lines.push(
        `必需检查 (${value.required.length}): ${value.required.join(', ') || '(无)'}` +
          (value.missing?.length ? ` · 缺少: ${value.missing.join(', ')}` : '')
      )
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
    if (typeof adapter.getPullReadiness !== 'function')
      throw new PlatformError('unsupported', platform + ' does not provide a pull-readiness summary')
    const value = await adapter.getPullReadiness(ref, number)
    const lines = [
      `# ${platform} ${ref.path} !${number} · merge readiness`,
      '',
      `就绪: ${value.ready ? (value.uncertain ? '暂无已知阻塞（有未知项，见提醒）' : '是（建议）') : '否'} · mergeable: ${value.mergeable === null || value.mergeable === undefined ? '未知' : value.mergeable} · mergeableState: ${value.mergeableState ?? '未知'} · reviewDecision: ${value.reviewDecision ?? '未知'}`,
      `评审: ${value.reviews.total} 条（approve ${value.reviews.approved} / changes_requested ${value.reviews.changesRequested}） · 未解决行内评论: ${value.unresolvedReviewComments}`,
      `CI: ${value.checks ? value.checks.state + ' · satisfied=' + value.checks.satisfied + ' · stale=' + value.checks.stale + ' · requiredKnown=' + value.checks.requiredKnown : '未读取'}`
    ]
    if (value.blockers.length) lines.push('', '## 阻塞项（仅建议，不会阻止合并）', ...value.blockers.map((b: string) => '- ' + b))
    if (value.warnings.length) lines.push('', '## 提醒', ...value.warnings.map((w: string) => '- ' + w))
    lines.push('', '这是只读建议；真正合并前仍需 `pull_merge` 的 expectedHeadSha 校验。')
    return lines.join('\n')
  }

  if (action === 'pull_review_comments') {
    if (!args.number) throw new PlatformError('invalid', 'number is required for action=pull_review_comments')
    checkAbort()
    const number = plainId(args.number, 'number')
    if (typeof adapter.listReviewComments !== 'function')
      throw new PlatformError('unsupported', platform + ' does not support inline review comments')
    const result = await adapter.listReviewComments(ref, number, { page, limit })
    const lines = [
      `# ${platform} ${ref.path} !${number} · inline review comments (${result.items.length}${result.page.nextPage ? '+' : ''})`,
      ''
    ]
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
      lines.push(
        lineOfMilestone(ms),
        ...(ms.description ? ['  ' + String(ms.description).replace(/\s+/g, ' ').slice(0, 200)] : []),
        ...(ms.webUrl ? ['  ' + ms.webUrl] : [])
      )
    }
    if (list.length >= limit) lines.push('', `还有更多：传 page=${page + 1}`)
    return lines.join('\n')
  }

  throw new PlatformError('invalid', `unsupported action: ${action}`)
}
