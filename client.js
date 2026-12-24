/**
 * 项目追踪 — browser half. Registers one sidebar entry, one keyed main page and the DSH Settings section.
 * Talks only to this package's owner-authenticated Host routes under /api/dsh-tracker.
 * Delivered through the DSH client module loader; the only runtime import is react.
 */
(function () {
  'use strict'

  var React = null
  var h = null

  var PACKAGE = 'dsh-tracker'
  var PANEL_ID = 'dsh-tracker'
  var NS = 'dshTracker'
  var API_BASE = 'api/dsh-tracker/'


  function t(key) {
    var lang = 'zh'
    try {
      var l = document.documentElement.lang || navigator.language || 'zh'
      if (/^en/i.test(l)) lang = 'en'
    } catch (err) {}
    var dict = lang === 'en' ? EN : ZH
    return dict[key] || ZH[key] || key
  }

  function stateLabel(value) {
    var key = 'state.' + value
    var label = t(key)
    return label === key ? String(value) : label
  }

  function isEnglish() {
    try {
      var l = document.documentElement.lang || navigator.language || 'zh'
      return /^en/i.test(l)
    } catch (err) { return false }
  }

  function pageLabel(n) { return isEnglish() ? 'Page ' + n : '第 ' + n + ' 页' }

  function projectKey(p) { return p.platform + '|' + p.path }


  function shortTime(value) {
    if (!value) return ''
    var d = new Date(value)
    if (isNaN(d.getTime())) return String(value)
    var now = Date.now()
    var diff = now - d.getTime()
    var day = 86400000
    if (diff >= 0 && diff < day) return Math.max(1, Math.round(diff / 3600000)) + (isEnglish() ? 'h ago' : ' 小时前')
    if (diff >= day && diff < day * 60) return Math.round(diff / day) + (isEnglish() ? 'd ago' : ' 天前')
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
  }

  async function api(path, options) {
    var opts = options || {}
    var res
    try {
      res = await fetch(API_BASE + path, {
        method: opts.method || 'GET',
        headers: Object.assign({ Accept: 'application/json' }, opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        credentials: 'same-origin',
        cache: 'no-store'
      })
    } catch (err) {
      var nerr = new Error(t('network.error'))
      nerr.code = 'network'
      throw nerr
    }
    var json = null
    try { json = await res.json() } catch (err) {}
    if (!res.ok || (json && json.ok === false)) {
      var info = json && json.error ? json.error : {}
      var err = new Error(info.message || ('HTTP ' + res.status))
      err.code = info.code || 'unavailable'
      throw err
    }
    return json ? json.value : null
  }

  function withParams(path, params) {
    var q = []
    for (var name in params) {
      if (Object.prototype.hasOwnProperty.call(params, name) && params[name] !== undefined && params[name] !== null && params[name] !== '') {
        q.push(encodeURIComponent(name) + '=' + encodeURIComponent(String(params[name])))
      }
    }
    return q.length ? path + '?' + q.join('&') : path
  }

  function fieldValue(event) { return event && event.target ? event.target.value : '' }

  function fieldChecked(event) { return !!(event && event.target && event.target.checked) }

  /** Dictionaries. zh is the default; en covers core labels. */
  var ZH = {
    'entry.label': '项目追踪',
    'page.title': '项目追踪',
    'page.subtitle': '先看本地 git 状态；远端 Issue、PR 需要时再下钻',
    'refresh': '刷新',
    'loading': '读取中…',
    'empty': '暂无内容',
    'projects': '仓库',
    'projects.all': '全部平台',
    'projects.search': '筛选仓库…',
    'projects.empty': '没有可见的仓库',
    'projects.select': '从左侧选一个仓库查看 Issue、Milestone 和 PR',
    'projects.failed': '仓库列表加载失败，点「刷新」重试',
    'projects.partial': '部分平台加载仓库失败：',
    'projects.more': '加载更多仓库',
    'projects.private': '私有',
    'accounts': '账号',
    'accounts.none': '未配置任何平台令牌',
    'accounts.ok': '已连接',
    'accounts.fail': '不可用',
    'policy.readonly': '只读模式（写操作已关闭）',
    'policy.writable': '写操作已开启',
    'policy.dryrun': 'dry-run（只预览不写入）',
    'tabs.issues': 'Issue',
    'tabs.milestones': 'Milestone',
    'tabs.pulls': 'Pull Request',
    'issues.open': '开放',
    'issues.all': '全部',
    'issues.new': '新建 Issue',
    'issues.title': '标题',
    'issues.body': '正文（Markdown）',
    'issues.labels': '标签（逗号分隔）',
    'issues.assignee': '负责人',
    'issues.milestone': 'Milestone 序号',
    'issues.milestone.label': 'Milestone:',
    'issues.create': '创建',
    'issues.cancel': '取消',
    'issues.comment': '评论',
    'issues.comment.send': '发表评论',
    'issues.detail': '返回列表',
    'issues.empty': '没有 Issue',
    'issues.approved': '已批准',
    'issues.closed': '已关闭',
    'milestones.new': '新建 Milestone',
    'milestones.title': '标题',
    'milestones.due': '截止日期（YYYY-MM-DD）',
    'milestones.description': '描述',
    'milestones.create': '创建',
    'milestones.open': '开放',
    'milestones.state': '状态',
    'milestones.all': '全部',
    'milestones.empty': '没有 Milestone',
    'milestones.due.short': '截止',
    'milestones.progress': '进度',
    'milestones.required.due': 'Gitee 新建 Milestone 必须填写截止日期',
    'milestones.delete': '删除',
    'milestones.confirm': '确认删除这个 Milestone？',
    'pulls.open': '开放',
    'pulls.closed': '已关闭',
    'pulls.all': '全部',
    'pulls.empty': '没有 Pull Request',
    'pulls.draft': '草稿',
    'pulls.detail': '返回列表',
    'pulls.diff': '变更',
    'pulls.comment': '发表评论',
    'pulls.review.approve': '批准',
    'pulls.review.request_changes': '请求修改',
    'pulls.review.comment': '评审意见',
    'pulls.review.force': '强制审查通过',
    'pulls.checks': 'CI 检查',
    'pulls.checks.none': '这个 PR 还没有 CI 检查',
    'pulls.checks.state.success': '通过',
    'pulls.checks.state.failure': '未通过',
    'pulls.checks.state.pending': '进行中',
    'pulls.checks.state.none': '无检查',
    'pulls.checks.refresh': '刷新检查',
    'pulls.checks.sha': '提交',
    'pulls.checks.open': '查看详情',
    'pulls.checks.requiredKnown': '必需检查',
    'pulls.checks.missing': '缺少必需检查',
    'pulls.checks.stale': '检查基于旧提交（STALE）',
    'pulls.checks.satisfied': '必需检查已满足',
    'pulls.checks.notSatisfied': '检查未满足',
    'pulls.readiness': '合并就绪度（建议）',
    'pulls.readiness.ready': '看起来可以合并',
    'pulls.readiness.readyWithUnknown': '暂无已知阻塞（有未知/提醒项）',
    'pulls.readiness.notReady': '还不能合并',
    'pulls.readiness.blockers': '阻塞项',
    'pulls.readiness.warnings': '提醒',
    'pulls.readiness.note': '只读建议，不会自动合并；合并仍需 pull_merge 的 expectedHeadSha。',
    'pulls.readiness.refresh': '重算就绪度',
    'pulls.readiness.unavailable': '就绪度暂不可用',
    'pulls.readiness.mergeable': '可合并',
    'pulls.readiness.mergeable.null': '未知',
    'pulls.readiness.mergeable.false': '有冲突/不可合并',
    'pulls.readiness.blocker.not-open': 'PR 不是 open',
    'pulls.readiness.blocker.draft': 'PR 仍是 draft，先转 ready',
    'pulls.readiness.blocker.merge-conflict': '存在合并冲突',
    'pulls.readiness.blocker.merge-blocked': '分支保护规则未满足',
    'pulls.readiness.blocker.merge-dirty': '存在冲突（mergeStateStatus=dirty）',
    'pulls.readiness.blocker.review-changes-requested': '评审要求修改（CHANGES_REQUESTED）',
    'pulls.readiness.blocker.review-required': '还需要评审批准（REVIEW_REQUIRED）',
    'pulls.readiness.blocker.checks-missing': '没有读取到 CI 检查',
    'pulls.readiness.blocker.checks-none': '没有任何 CI 检查项（不等于通过）',
    'pulls.readiness.blocker.checks-failure': 'CI 检查未通过',
    'pulls.readiness.blocker.checks-pending': 'CI 检查尚未完成',
    'pulls.readiness.blocker.checks-stale': 'CI 检查已过期（不是当前 head SHA）',
    'pulls.readiness.blocker.checks-required-missing': '缺少必需检查',
    'pulls.readiness.blocker.checks-satisfied-false': '必需检查未满足',
    'pulls.readiness.blocker.reviews-changes-requested': '已提交的评审中有 CHANGES_REQUESTED',
    'pulls.readiness.blocker.review-comments-unresolved': '有未解决的行内评审评论',
    'pulls.readiness.warning.mergeable-unknown': 'mergeable 未知（平台仍在计算，或不提供）',
    'pulls.readiness.warning.behind-base': '分支落后 base（behind）',
    'pulls.readiness.warning.review-decision-unknown': 'reviewDecision 未知（未启用评审要求，或 Gitee 不提供）',
    'pulls.readiness.warning.required-checks-unknown': '无法读取 required checks（分支保护不可见或无保护规则）',
    'pulls.reviews': '已提交的评审',
    'pulls.reviews.none': '还没有评审记录',
    'pulls.reviewComments': '行内评审评论',
    'pulls.reviewComments.none': '还没有行内评审评论',
    'pulls.reviewComments.path': '文件',
    'pulls.reviewComments.line': '行号',
    'pulls.reviewComments.body': '写行内评论…',
    'pulls.reviewComments.add': '发表行内评论',
    'pulls.reviewComments.saved': '行内评论已发表',
    'pulls.reviewComments.resolved': '已解决',
    'pulls.reviewComments.unresolved': '未解决',
    'pulls.reviewComments.giteeHint': 'Gitee：position 是 diff 位置（从 1 起按 diff 行计），不是文件行号',
    'pulls.reviewComments.githubHint': 'GitHub：line 是新文件里的行号（右侧为新增行）',
    'pulls.reviewComments.locator': '请填写位置（正整数）',
    'pulls.reviewComments.path.placeholder': '例如 src/app.js',
    'pulls.reviewComments.line.placeholder': '位置 / 行号',
    'pulls.reviewComments.diffLine': 'diff 位置',
    'pulls.reviewComments.fileLine': '行号',
    'pulls.merge': '合并',
    'pulls.merge.method': '合并方式',
    'pulls.merge.confirm': '确认合并这个 PR？',
    'pulls.close': '关闭',
    'pulls.ready': '标记为可评审',
    'pulls.reopen': '重新打开',
    'pulls.merged': '已合并',
    'pulls.no.diff': '没有变更内容',
    'pulls.too.big': '变更较大，已截断显示',
    'write.disabled': '写操作已关闭：在 DSH 设置 →「项目追踪」→ 可写策略里打开「允许写操作」后生效',
    'write.not.allowed': '只读此仓库：它不在 allowRepos 写白名单中（可在 设置 →「项目追踪」里添加）',
    'error': '出错',
    'confirm': '确认',
    'saved': '已完成',
    'network.error': '网络错误：无法连接 DSH Host',
    'search': '搜索',
    'page.prev': '上一页',
    'page.next': '下一页',
    'edit': '编辑',
    'save': '保存修改',
    'cancel': '取消',
    'comments': '评论',
    'comments.empty': '暂无评论',
    'comments.more': '加载更多评论',
    'issues.search': '搜索标题或正文（回车）',
    'issues.edit': '编辑 Issue',
    'state.open': '开放',
    'state.closed': '已关闭',
    'state.merged': '已合并',
    'state.progressing': '进行中',
    'issues.state.open': '开放',
    'issues.state.closed': '已关闭',
    'issues.state.progressing': '进行中',
    'issues.comment.placeholder': '写评论…',
    'milestones.edit': '编辑 Milestone',
    'pulls.new': '新建 Pull Request',
    'pulls.title': '标题',
    'pulls.body': '正文（Markdown）',
    'pulls.head': '源分支',
    'pulls.base': '目标分支',
    'pulls.draft.option': '草稿',
    'pulls.create': '创建',
    'pulls.comment.placeholder': '写评论…',
    'pulls.review': '评审',
    'pulls.review.body': '评审说明（可选）',
    'pulls.delete.branch': '合并后删除源分支',
    'pulls.only.open.merge': '只有开放中的 PR 可以合并',
    'pulls.only.open.review': '只有开放中的 PR 可以评审',
    'pulls.only.open.close': '只有开放中的 PR 可以关闭',
    'pulls.only.closed.reopen': '只有已关闭的 PR 可以重新打开',
    'pulls.no.sha': '缺少 head SHA，已禁用合并',
    'pulls.diff.truncated': 'Gitee 的 files 接口最多返回 100 个文件，当前 diff 可能不完整',
    'settings.nav': '项目追踪',
    'settings.title': '项目追踪设置',
    'settings.sub': '管理 GitHub 与 Gitee 的账号令牌、可写策略与高级连接。令牌只保存进 DSH 凭据库，页面不会回显。',
    'settings.loading': '读取设置中…',
    'settings.tokens': '账号令牌',
    'settings.tokens.hint': '令牌保存在 DSH 凭据库（按 tokenRef 引用）；保存后可立即生效，无需重启。清空输入框不会改动已有令牌。',
    'settings.token.configured': '已配置',
    'settings.token.missing': '未配置',
    'settings.token.placeholder': '粘贴新的 {platform} 令牌…',
    'settings.token.save': '保存令牌',
    'settings.token.clear': '清除令牌',
    'settings.token.updated': '令牌已保存到 DSH 凭据库。',
    'settings.token.cleared': '已清除 DSH 凭据库里的令牌（环境变量回退仍可能生效）。',
    'settings.token.source.file': 'DSH 凭据库',
    'settings.token.source.env': '环境变量',
    'settings.token.source.unknown': '来源未知',
    'settings.env.hint': '没有 DSH 凭据时也读取环境变量 {env}（仅进程环境，不写入）。',
    'settings.policy': '可写策略',
    'settings.policy.hint': 'writeEnabled 默认关闭；只有显式开启后，界面和 Host 才允许写操作。',
    'settings.writeEnabled': '允许写操作（writeEnabled）',
    'settings.writeEnabled.hint': '开启后可在界面新建/编辑 Issue、PR、Milestone 等；仍受 allowRepos 与 allowHosts 限制。',
    'settings.agentWrites': '允许 DSH agent 通过 tracker 写操作（agentWrites）',
    'settings.agentWrites.hint': '默认关闭。开启后模型可调用 tracker 的写 action（发评论、建 issue、评审等），同样受 writeEnabled、allowRepos、dryRun 与审计约束；每次写都会留在审计日志。',
    'settings.dryRun': 'dry-run：只预览、不写入（dryRun）',
    'settings.dryRun.hint': '开启后所有写操作只返回计划与审计记录，不会发往 GitHub / Gitee。',
    'settings.allowRepos': '可写仓库白名单（allowRepos）',
    'settings.allowRepos.hint': '每行一个 owner/repo；留空表示不限制可写仓库。只影响写，不影响读取。',
    'settings.allowHosts': '额外 API 主机白名单（allowHosts）',
    'settings.allowHosts.hint': '每行一个主机名；仅当 apiBase 指向非 api.github.com / gitee.com 的主机时需要填写。',
    'settings.advanced': '高级：平台与连接',
    'settings.enabled': '启用 {platform} 平台',
    'settings.tokenRef': '凭据引用名（tokenRef）',
    'settings.tokenRef.hint': 'DSH 凭据库 / 环境变量中的键名；默认 TRACKER_{P}_TOKEN 与 {ENV}。',
    'settings.apiBase': 'API 基地址（apiBase）',
    'settings.apiBase.hint': '留空使用默认地址 默认：{url}',
    'settings.ghCommand': 'GitHub CLI 路径（ghCommand）',
    'settings.ghCommand.hint': '可选：没有 GitHub 凭据时回退到 gh auth token 的可执行文件路径。',
    'settings.save': '保存设置',
    'settings.saved': '设置已保存，插件将热重载后生效。',
    'settings.saved.tokens': '令牌已保存。',
    'settings.save.failed': '保存失败',
    'settings.readonly.config': '当前无法在此页面保存配置（该 profile 没有可用的 configEditor 或插件配置项）。仍可编辑令牌与查看当前值。',
    'settings.readonly.tokens': '当前无法在此页面写入令牌（DSH 凭据服务不可用）。',
    'settings.validation.repos': 'allowRepos 必须是 owner/repo 形式，每行一个。',
    'settings.validation.hosts': 'allowHosts 必须是主机名，例如 api.github.com。',
    'settings.changed': '已修改：',
    'settings.save.tokens.first': '请先保存或清除令牌。',
    'settings.more': '其余配置',
    'settings.more.body': '还可通过 profile 的 cordis.patch.yml 配置 stateDir（审计与幂等缓存的目录，默认 %LOCALAPPDATA%\\dsh-tracker，或用环境变量 TRACKER_STATE_DIR）。令牌不接受明文写入配置文件；旧字段 github.token / gitee.token 会被忽略。界面保存会写回 profile patch，并热重载本插件。',
    'settings.localRoots': '本地扫描目录（localRoots）',
    'settings.localRoots.hint': '「我的项目」页要扫描的本地项目根目录：每行一个绝对路径。留空时自动使用 DSH 工作区列表及其父目录，不需要这里配置。',
    'settings.localAttention.title': '「需要注意」规则（本地仓库）',
    'settings.localAttention.hint': '默认只把「有未提交改动」和「有未推送提交」算作需要注意。下面三项默认关闭 / 0，按需开启，不会突然打扰你。',
    'settings.localAttentionBehind': '落后上游也提醒',
    'settings.localAttentionBehind.hint': 'behind > 0（本地落后 origin）也算需要注意。',
    'settings.localAttentionNoUpstream': '没有上游也提醒',
    'settings.localAttentionNoUpstream.hint': '没有配置 upstream 的仓库也算需要注意。',
    'settings.localAttentionStaleDays': '超过 N 天未提交提醒（0 关闭）',
    'settings.localAttentionStaleDays.hint': '按最后提交日期算整天数；0 = 关闭，例如填 30 表示 30 天及以上没提交就进入「需要注意」。上限 3650。',
    'settings.localRoots.example': '每行一个绝对目录，例如 D:\\Projects 或 D:\\Projects\\work。只读扫描：只会读取仓库的 git 状态，不会执行提交、推送或切分支。',
    'mode.tickets': '工单',
    'mode.inbox': '待我处理',
    'mode.review': '复盘',
    'review.title': '里程碑进度汇总',
    'review.loading': '正在汇总里程碑…',
    'review.counts': '里程碑',
    'review.overdue': '逾期',
    'review.empty': '没有匹配的里程碑',
    'review.readonly': '只读：跨仓库汇总当前账号可见仓库的里程碑进度；不改里程碑、不写远端。',
    'digest.title': '周报 / 站会摘要',
    'digest.days': '天',
    'digest.loading': '正在生成周报…',
    'digest.copy': '复制 Markdown',
    'digest.preview': '周报 Markdown 预览',
    'digest.copied': 'Markdown 已复制到剪贴板',
    'digest.copyFailed': '复制失败，请手动选择预览框里的文本',
    'digest.readonly': '只读：GitHub Search 取最近 N 天的已合并 PR、已关闭 issue、我新建的 PR / issue，生成 Markdown；不写远端、不发通知。',
    'inbox.loading': '正在汇总待我处理的条目…',
    'inbox.readonly': '只读汇总：指给我的 issue、请我评审的 PR、我的 PR CI 失败。不会指派、评审或合并任何东西。',
    'inbox.bucket.assigned': '指给我',
    'inbox.bucket.reviewRequested': '请我评审',
    'inbox.bucket.ciFailing': '我的 PR CI 失败',
    'inbox.empty': '暂无',
    'inbox.draft': '草稿',
    'changes.title': '上次查看以来的变化',
    'changes.firstRun': '还没有基线：点「标记已查看」记录当前时间，之后这里会列出新的或更新的条目。',
    'changes.since': '自',
    'changes.items': '条变化',
    'changes.none': '自上次查看以来没有变化。',
    'changes.mark': '标记已查看',
    'changes.marked': '已记录当前时间作为 lastSeen 游标。',
    'changes.readonly': '只读摘要（GitHub 收件箱的条目按 updatedAt 增量）；「标记已查看」只写本地 stateDir 游标，不会写 GitHub / Gitee。',
    'tickets.title': '工单队列',
    'tickets.hint': '一张工单 = 一个持久化工作项：引擎为它开独立 DSH 会话 + git worktree，worker 改完代码后引擎提交、可开草稿 PR、把结果回帖到 issue。默认关闭（ticketsEnabled）。',
    'tickets.engine.off': '工单引擎已关闭（ticketsEnabled=false）。在设置 →「工单引擎」打开后才能查看、创建和运行工单。',
    'tickets.engine.on': '工单引擎已开启',
    'tickets.autoPr.on': '自动草稿 PR: 开启',
    'tickets.autoPr.off': '自动草稿 PR: 关闭',
    'tickets.running': '运行中',
    'tickets.empty': '还没有工单',
    'tickets.empty.hint': '在下面填一个工单（平台、仓库、标题），或到 Issue 里加标签 / @提及触发（需 ticketLabels / ticketMentions）。',
    'tickets.state': '状态',
    'tickets.state.queued': '排队中',
    'tickets.state.running': '运行中',
    'tickets.state.done': '已完成',
    'tickets.state.failed': '失败',
    'tickets.state.cancelled': '已取消',
    'tickets.state.skipped': '已跳过',
    'tickets.trigger.manual': '手动',
    'tickets.trigger.mention': '@提及',
    'tickets.trigger.label': '标签',
    'tickets.new': '新建工单',
    'tickets.new.title': '标题',
    'tickets.new.body': '说明（可选，Markdown）',
    'tickets.new.platform': '平台',
    'tickets.new.project': '仓库（owner/repo）',
    'tickets.new.number': 'Issue 编号（可选）',
    'tickets.new.create': '创建工单',
    'tickets.new.createRun': '创建并运行',
    'tickets.detail': '工单详情',
    'tickets.select': '从左侧选一张工单',
    'tickets.run': '运行',
    'tickets.run.confirm': '确认并运行',
    'tickets.cancel': '取消',
    'tickets.retry': '重试',
    'tickets.poll': '扫描触发',
    'tickets.refresh': '刷新',
    'tickets.run.hint': '运行会在后台的独立 DSH 会话 + git worktree 中执行；可随时取消。',
    'tickets.detail.summary': 'Worker 总结',
    'tickets.detail.history': '历史',
    'tickets.detail.error': '错误',
    'tickets.detail.warning': '提醒',
    'tickets.detail.session': 'Worker 会话',
    'tickets.detail.pr': 'PR',
    'tickets.detail.branch': '分支',
    'tickets.detail.created': '创建时间',
    'tickets.detail.attempts': '尝试',
    'tickets.detail.worktree': 'Worktree',
    'tickets.detail.commits': '提交数',
    'tickets.detail.sandbox': 'Worker 沙箱',
    'tickets.detail.verify': '提交前验收',
    'tickets.detail.verify.ok': '通过',
    'tickets.detail.verify.failed': '失败',
    'tickets.approval.pending': '待人工确认：这条 @提及 触发的工单来自外部评论，不会自动运行。点「运行」前请先看清说明（它会成为 worker 的原始需求）。',
    'tickets.flow.stage': 'Flow 阶段',
    'tickets.flow.stage.queued': '排队中',
    'tickets.flow.stage.running': '运行中',
    'tickets.flow.stage.verification-failed': '验收失败',
    'tickets.flow.stage.awaiting-pr': '已完成，尚未开 PR',
    'tickets.flow.stage.pr-draft': 'PR 草稿',
    'tickets.flow.stage.pr-blocked': 'PR 未就绪',
    'tickets.flow.stage.pr-ready': 'PR 就绪（建议）',
    'tickets.flow.stage.pr-merged': 'PR 已合并',
    'tickets.flow.stage.cleaned': '已清理',
    'tickets.flow.stage.failed': '失败',
    'tickets.flow.stage.cancelled': '已取消',
    'tickets.flow.stage.skipped': '已跳过',
    'tickets.flow.next': '下一步（建议）',
    'tickets.flow.readiness': '合并就绪度',
    'tickets.approval.badge': '待确认',
    'tickets.settings.title': '工单引擎',
    'tickets.settings.hint': 'M2：标签/@提及触发 → 持久队列 → 每工单独立会话 + worktree → 结果回帖 / 草稿 PR。全部默认关闭。',
    'settings.ticketsEnabled': '启用工单引擎（ticketsEnabled）',
    'settings.ticketsEnabled.hint': '开启后可在「工单」页建工单、运行 worker，并可用 ticket_poll 扫描触发。默认关闭。',
    'settings.ticketAutoRun': '触发后自动运行（ticketAutoRun）',
    'settings.ticketAutoRun.hint': '自动轮询发现新工单时立刻交给 worker 会话（否则只入队列，等 ticket_run 或界面点运行）。@提及 触发的工单来自外部评论，永远不会自动运行：必须先人工确认（ticket_run / 界面「运行」）。',
    'settings.ticketAutoPr': '自动开草稿 PR（ticketAutoPr）',
    'settings.ticketAutoPr.hint': 'worker 改动提交后自动 push 分支并开 draft PR。需要 writeEnabled；不自动合并。',
    'settings.ticketVerifyCommand': '提交前验收命令（ticketVerifyCommand）',
    'settings.ticketVerifyCommand.hint': '可选。worker 结束后、引擎提交前，在工单 worktree 里执行这条命令（通过 shell）；退出码非 0 则工单失败、不提交不 push。留空则只依赖 worker 自己跑的测试。',
    'settings.ticketVerifyTimeoutSec': '验收命令超时（秒，ticketVerifyTimeoutSec）',
    'settings.ticketVerifyTimeoutSec.hint': '10–3600 秒，默认 600。超时视为验收失败。',
    'settings.ticketCleanup': '完成后清理 worktree（ticketCleanup）',
    'settings.ticketCleanup.hint': 'done 后删除工单的 worktree 与本地 ticket 分支（仅当已开 PR/push，或没有提交时）；没有 PR 的未推送提交不会被丢弃。默认关闭。',
    'settings.ticketLabels': '标签触发（ticketLabels）',
    'settings.ticketLabels.hint': '逗号分隔；带这些标签的 open issue 在 ticket_poll 时会入队一张工单。',
    'settings.ticketMentions': '@提及触发（ticketMentions）',
    'settings.ticketMentions.hint': '逗号分隔，如 @你的机器人账号；issue 评论里出现这些文本会入队工单（跳过自己发的评论）。评论内容是不可信数据：工单只排队、不自动运行，需人工点「运行」确认；worker 被限制在 workspace-write 沙箱。',
    'settings.ticketRepos': '工单仓库（ticketRepos）',
    'settings.ticketRepos.hint': '逗号或换行分隔，owner/repo 或 github:owner/repo；留空则 ticket_poll 不扫描任何仓库。',
    'settings.ticketPreset': 'Worker 预设（ticketPreset）',
    'settings.ticketPreset.hint': 'worker 会话使用的 DSH agent preset，默认 standard。',
    'settings.ticketTimeoutSec': 'Worker 超时（秒，ticketTimeoutSec）',
    'settings.ticketTimeoutSec.hint': '单张工单最长运行时间，30–3600 秒，默认 1200。超时会取消该 worker 并标失败。',
    'settings.back': '返回项目追踪',
    'mode.local': '我的项目',
    'mode.remote': '远端 Issue / PR',
    'local.loading': '正在读取本地 git 状态…',
    'local.stat.total': '本地仓库',
    'local.stat.attention': '需要你处理',
    'local.stat.attention.hint': '含已开启的规则（设置可调）',
    'local.attention.behind': '需注意 · 落后上游',
    'local.attention.noUpstream': '需注意 · 未设上游',
    'local.attention.stale': '久未提交',
    'local.attention.days': ' 天',
    'local.stat.dirty': '有未提交改动',
    'local.stat.ahead': '有未推送提交',
    'local.stat.noupstream': '没有上游',
    'local.filter.attention': '需要注意',
    'local.filter.all': '全部',
    'local.filter.dirty': '未提交',
    'local.filter.ahead': '未推送',
    'local.search': '筛选本地仓库（名字 / 路径 / 远端）…',
    'local.empty.attention': '全部干净，没有需要处理的仓库',
    'local.empty.all': '还没有发现本地 git 仓库',
    'local.empty.hint': '到 DSH 设置 →「项目追踪」→「本地扫描目录（localRoots）」里添加项目根目录，例如 D:\\Projects；留空时自动读取 DSH 工作区及其父目录。',
    'local.detail.none': '从左侧选一个仓库',
    'local.clean': '工作区干净',
    'local.changed': '未提交的改动',
    'local.unpushed': '未推送的提交',
    'local.recent': '最近提交',
    'local.branches': '分支',
    'local.remote': '远端',
    'local.remote.none': '没有配置远端（git remote）',
    'local.remote.open': '查看远端 Issue / PR',
    'local.action.copy': '复制路径',
    'local.action.copyFailed': '复制失败，请手动选择路径：',
    'local.action.copied': '路径已复制到剪贴板',
    'local.action.openFolder': '在文件管理器中打开',
    'local.action.opened': '已在文件管理器中打开',
    'local.action.openFailed': '无法打开文件管理器（DSH 桌面打开能力不可用）',
    'local.action.unsupported': '当前环境没有提供「在文件管理器中打开」能力（缺少 DSH desktopFiles 服务）',
    'local.remote.hint': 'Issue、PR、里程碑是远端的另一层，点「远端 Issue / PR」页签再看。',
    'local.noCommits': '尚无提交',
    'local.noUpstream': '没有上游',
    'local.dirty': '未提交',
    'local.ahead': '未推送',
    'local.behind': '落后',
    'local.readonly': '本地 git 只扫描状态，不会 commit / push 或改动你的工作区。远端 Issue / PR 的写入由「可写策略」控制（当前状态见远端页签顶部）。',
    'local.scope': '扫描范围',
    'local.unknownChange': '改动',
    'local.prefs.pin': '置顶',
    'local.prefs.unpin': '取消置顶',
    'local.prefs.ignore': '忽略',
    'local.prefs.unignore': '取消忽略',
    'local.prefs.group': '分组（可选）',
    'local.prefs.allGroups': '全部分组',
    'local.prefs.showIgnored': '显示已忽略',
    'local.prefs.hideIgnored': '隐藏已忽略',
    'links.title': '当前分支关联',
    'links.hint': '按需查询当前分支对应的 PR 与 issue（只读，不会自动请求 GitHub / Gitee）',
    'links.find': '查找关联',
    'links.refresh': '重新查找',
    'links.pulls': '关联 PR',
    'links.issues': '关联 Issue',
    'links.noPulls': '没有找到该分支的 PR',
    'links.noIssues': '没有找到关联 issue',
    'links.candidates': '候选编号',
    'links.state.open': 'open',
    'links.state.closed': 'closed',
    'links.state.merged': 'merged',
  }

  var EN = {
    'entry.label': 'Project tracker',
    'page.title': 'Project tracker',
    'page.subtitle': 'Local git state first; drill down to remote issues and PRs when needed',
    'refresh': 'Refresh',
    'loading': 'Loading…',
    'empty': 'Nothing here yet',
    'projects': 'Repositories',
    'projects.all': 'All platforms',
    'projects.search': 'Filter repositories…',
    'projects.empty': 'No visible repositories',
    'projects.select': 'Choose a repository on the left to see its issues, milestones and pull requests',
    'projects.failed': 'Could not load repositories — click Refresh to retry',
    'projects.partial': 'Some platform repository lists failed to load:',
    'projects.more': 'Load more repositories',
    'projects.private': 'private',
    'accounts': 'Accounts',
    'accounts.none': 'No platform token configured',
    'accounts.ok': 'Connected',
    'accounts.fail': 'Unavailable',
    'policy.readonly': 'Read-only (writes disabled)',
    'policy.writable': 'Writes enabled',
    'policy.dryrun': 'dry-run (preview only)',
    'tabs.issues': 'Issues',
    'tabs.milestones': 'Milestones',
    'tabs.pulls': 'Pull requests',
    'issues.open': 'Open',
    'issues.all': 'All',
    'issues.new': 'New issue',
    'issues.title': 'Title',
    'issues.body': 'Body (Markdown)',
    'issues.labels': 'Labels (comma separated)',
    'issues.assignee': 'Assignee',
    'issues.milestone': 'Milestone number',
    'issues.milestone.label': 'Milestone:',
    'issues.create': 'Create',
    'issues.cancel': 'Cancel',
    'issues.comment': 'Comment',
    'issues.comment.send': 'Post comment',
    'issues.detail': 'Back to list',
    'issues.empty': 'No issues',
    'issues.approved': 'approved',
    'issues.closed': 'closed',
    'milestones.new': 'New milestone',
    'milestones.title': 'Title',
    'milestones.due': 'Due date (YYYY-MM-DD)',
    'milestones.description': 'Description',
    'milestones.create': 'Create',
    'milestones.open': 'Open',
    'milestones.state': 'State',
    'milestones.all': 'All',
    'milestones.empty': 'No milestones',
    'milestones.due.short': 'due',
    'milestones.progress': 'Progress',
    'milestones.required.due': 'Gitee requires a due date when creating a milestone',
    'milestones.delete': 'Delete',
    'milestones.confirm': 'Delete this milestone?',
    'pulls.open': 'Open',
    'pulls.closed': 'Closed',
    'pulls.all': 'All',
    'pulls.empty': 'No pull requests',
    'pulls.draft': 'draft',
    'pulls.detail': 'Back to list',
    'pulls.diff': 'Changes',
    'pulls.comment': 'Post comment',
    'pulls.review.approve': 'Approve',
    'pulls.review.request_changes': 'Request changes',
    'pulls.review.comment': 'Review comment',
    'pulls.review.force': 'Force-approve review',
    'pulls.checks': 'CI checks',
    'pulls.checks.none': 'No CI checks on this pull request yet',
    'pulls.checks.state.success': 'Passed',
    'pulls.checks.state.failure': 'Failed',
    'pulls.checks.state.pending': 'Pending',
    'pulls.checks.state.none': 'No checks',
    'pulls.checks.refresh': 'Refresh checks',
    'pulls.checks.sha': 'Commit',
    'pulls.checks.open': 'Details',
    'pulls.checks.requiredKnown': 'Required checks',
    'pulls.checks.missing': 'Missing required checks',
    'pulls.checks.stale': 'Checks are stale (older commit)',
    'pulls.checks.satisfied': 'Required checks satisfied',
    'pulls.checks.notSatisfied': 'Checks not satisfied',
    'pulls.readiness': 'Merge readiness (advisory)',
    'pulls.readiness.ready': 'Looks merge-ready',
    'pulls.readiness.readyWithUnknown': 'No known blockers (unknowns / warnings below)',
    'pulls.readiness.notReady': 'Not ready to merge',
    'pulls.readiness.blockers': 'Blockers',
    'pulls.readiness.warnings': 'Warnings',
    'pulls.readiness.note': 'Read-only advice; nothing is auto-merged. Merging still requires pull_merge expectedHeadSha.',
    'pulls.readiness.refresh': 'Recompute readiness',
    'pulls.readiness.unavailable': 'Readiness unavailable',
    'pulls.readiness.mergeable': 'Mergeable',
    'pulls.readiness.mergeable.null': 'Unknown',
    'pulls.readiness.mergeable.false': 'Conflict / not mergeable',
    'pulls.readiness.blocker.not-open': 'PR is not open',
    'pulls.readiness.blocker.draft': 'PR is still a draft — mark it ready first',
    'pulls.readiness.blocker.merge-conflict': 'Merge conflict',
    'pulls.readiness.blocker.merge-blocked': 'Branch protection rules are not satisfied',
    'pulls.readiness.blocker.merge-dirty': 'Conflict (mergeStateStatus=dirty)',
    'pulls.readiness.blocker.review-changes-requested': 'Review requests changes (CHANGES_REQUESTED)',
    'pulls.readiness.blocker.review-required': 'Review approval required (REVIEW_REQUIRED)',
    'pulls.readiness.blocker.checks-missing': 'CI checks were not read',
    'pulls.readiness.blocker.checks-none': 'No CI checks at all (not the same as passing)',
    'pulls.readiness.blocker.checks-failure': 'CI checks failed',
    'pulls.readiness.blocker.checks-pending': 'CI checks are still running',
    'pulls.readiness.blocker.checks-stale': 'CI checks are stale (not the current head SHA)',
    'pulls.readiness.blocker.checks-required-missing': 'Missing required checks',
    'pulls.readiness.blocker.checks-satisfied-false': 'Required checks not satisfied',
    'pulls.readiness.blocker.reviews-changes-requested': 'A submitted review requests changes',
    'pulls.readiness.blocker.review-comments-unresolved': 'Unresolved inline review comments',
    'pulls.readiness.warning.mergeable-unknown': 'mergeable unknown (still computing or not provided)',
    'pulls.readiness.warning.behind-base': 'Branch is behind base',
    'pulls.readiness.warning.review-decision-unknown': 'reviewDecision unknown (no review requirement, or Gitee)',
    'pulls.readiness.warning.required-checks-unknown': 'Cannot read required checks (branch protection not visible or absent)',
    'pulls.reviews': 'Submitted reviews',
    'pulls.reviews.none': 'No reviews submitted yet',
    'pulls.reviewComments': 'Inline review comments',
    'pulls.reviewComments.none': 'No inline review comments yet',
    'pulls.reviewComments.path': 'File',
    'pulls.reviewComments.line': 'Line',
    'pulls.reviewComments.body': 'Write an inline comment…',
    'pulls.reviewComments.add': 'Post inline comment',
    'pulls.reviewComments.saved': 'Inline comment posted',
    'pulls.reviewComments.resolved': 'Resolved',
    'pulls.reviewComments.unresolved': 'Open',
    'pulls.reviewComments.giteeHint': 'Gitee: position is the diff position (1-based over diff lines), not the file line',
    'pulls.reviewComments.githubHint': 'GitHub: line is the line number in the new file (RIGHT = added lines)',
    'pulls.reviewComments.locator': 'Enter a position (positive integer)',
    'pulls.reviewComments.path.placeholder': 'e.g. src/app.js',
    'pulls.reviewComments.line.placeholder': 'Position / line',
    'pulls.reviewComments.diffLine': 'Diff position',
    'pulls.reviewComments.fileLine': 'Line',
    'pulls.merge': 'Merge',
    'pulls.merge.method': 'Merge method',
    'pulls.merge.confirm': 'Merge this pull request?',
    'pulls.close': 'Close',
    'pulls.ready': 'Mark ready for review',
    'pulls.reopen': 'Reopen',
    'pulls.merged': 'Merged',
    'pulls.no.diff': 'No changes',
    'pulls.too.big': 'Large change, truncated',
    'write.disabled': 'Writes are off: turn on writeEnabled in DSH Settings → Project tracker → Write policy',
    'write.not.allowed': 'Read-only: add this repository to allowRepos in Settings → Project tracker',
    'error': 'Error',
    'confirm': 'Confirm',
    'saved': 'Done',
    'network.error': 'Network error: cannot reach the DSH Host',
    'search': 'Search',
    'page.prev': 'Previous',
    'page.next': 'Next',
    'edit': 'Edit',
    'save': 'Save changes',
    'cancel': 'Cancel',
    'comments': 'Comments',
    'comments.empty': 'No comments yet',
    'comments.more': 'Load more comments',
    'issues.search': 'Search title or body (Enter)',
    'issues.edit': 'Edit issue',
    'state.open': 'Open',
    'state.closed': 'Closed',
    'state.merged': 'Merged',
    'state.progressing': 'In progress',
    'issues.state.open': 'Open',
    'issues.state.closed': 'Closed',
    'issues.state.progressing': 'In progress',
    'issues.comment.placeholder': 'Write a comment…',
    'milestones.edit': 'Edit milestone',
    'pulls.new': 'New pull request',
    'pulls.title': 'Title',
    'pulls.body': 'Body (Markdown)',
    'pulls.head': 'Head branch',
    'pulls.base': 'Base branch',
    'pulls.draft.option': 'Draft',
    'pulls.create': 'Create',
    'pulls.comment.placeholder': 'Write a comment…',
    'pulls.review': 'Review',
    'pulls.review.body': 'Review comment (optional)',
    'pulls.delete.branch': 'Delete source branch after merge',
    'pulls.only.open.merge': 'Only open pull requests can be merged',
    'pulls.only.open.review': 'Only open pull requests can be reviewed',
    'pulls.only.open.close': 'Only open pull requests can be closed',
    'pulls.only.closed.reopen': 'Only closed pull requests can be reopened',
    'pulls.no.sha': 'Head SHA is missing; merge is disabled',
    'pulls.diff.truncated': 'Gitee returns at most 100 files from this endpoint; the diff may be incomplete',
    'settings.nav': 'Project tracker',
    'settings.title': 'Project tracker settings',
    'settings.sub': 'Manage GitHub / Gitee account tokens, write policy, local scan roots and advanced connections. Tokens are stored in the DSH credential store and never shown again.',
    'settings.loading': 'Loading settings…',
    'settings.tokens': 'Account tokens',
    'settings.tokens.hint': 'Tokens live in the DSH credential store (referenced by tokenRef) and apply immediately after saving. Leaving the input empty keeps the current token.',
    'settings.token.configured': 'Configured',
    'settings.token.missing': 'Not configured',
    'settings.token.placeholder': 'Paste a new {platform} token…',
    'settings.token.save': 'Save token',
    'settings.token.clear': 'Clear token',
    'settings.token.updated': 'Token saved to the DSH credential store.',
    'settings.token.cleared': 'Token removed from the DSH credential store (environment fallbacks may still apply).',
    'settings.token.source.file': 'DSH credential store',
    'settings.token.source.env': 'Environment variable',
    'settings.token.source.unknown': 'Unknown source',
    'settings.env.hint': 'Without a stored credential, the environment variable {env} is also read (process env only, never written).',
    'settings.policy': 'Write policy',
    'settings.policy.hint': 'writeEnabled is off by default; writes are allowed only after you turn it on explicitly.',
    'settings.writeEnabled': 'Allow writes (writeEnabled)',
    'settings.writeEnabled.hint': 'Enables create/edit Issue, PR, Milestone in the UI; still constrained by allowRepos and allowHosts.',
    'settings.agentWrites': 'Allow DSH agents to write through tracker (agentWrites)',
    'settings.agentWrites.hint': 'Off by default. When on, the model can call tracker write actions (comment, create issue, review…), still bounded by writeEnabled, allowRepos, dryRun and audited.',
    'settings.dryRun': 'dry-run: preview only (dryRun)',
    'settings.dryRun.hint': 'Every write returns a plan and an audit record without calling GitHub or Gitee.',
    'settings.allowRepos': 'Writable repositories allowlist (allowRepos)',
    'settings.allowRepos.hint': 'One owner/repo per line; empty means any repository may be written. Affects writes only.',
    'settings.allowHosts': 'Extra API hosts allowlist (allowHosts)',
    'settings.allowHosts.hint': 'One hostname per line; only needed when apiBase points to a host other than api.github.com / gitee.com.',
    'settings.advanced': 'Advanced: platforms and connections',
    'settings.enabled': 'Enable the {platform} platform',
    'settings.tokenRef': 'Credential reference (tokenRef)',
    'settings.tokenRef.hint': 'Key in the DSH credential store / environment; defaults to TRACKER_{P}_TOKEN and {ENV}.',
    'settings.apiBase': 'API base URL (apiBase)',
    'settings.apiBase.hint': 'Leave empty for the default {url}',
    'settings.ghCommand': 'GitHub CLI path (ghCommand)',
    'settings.ghCommand.hint': 'Optional: executable for the gh auth token fallback when no GitHub credential exists.',
    'settings.save': 'Save settings',
    'settings.saved': 'Settings saved; the plugin reloads to apply them.',
    'settings.saved.tokens': 'Token saved.',
    'settings.save.failed': 'Save failed',
    'settings.readonly.config': 'Configuration cannot be saved on this page (this profile has no usable configEditor or plugin entry). Tokens can still be edited and values viewed.',
    'settings.readonly.tokens': 'Tokens cannot be written here (the DSH credentials service is unavailable).',
    'settings.validation.repos': 'allowRepos entries must be owner/repo, one per line.',
    'settings.validation.hosts': 'allowHosts entries must be hostnames such as api.github.com.',
    'settings.changed': 'Changed: ',
    'settings.save.tokens.first': 'Save or clear the token fields first.',
    'settings.more': 'Other configuration',
    'settings.more.body': 'You can also set stateDir via the profile cordis.patch.yml (audit and idempotency cache directory; defaults to %LOCALAPPDATA%\\dsh-tracker, or TRACKER_STATE_DIR). Plaintext tokens are not accepted in config; legacy github.token / gitee.token fields are ignored. Saving here writes the profile patch and hot-reloads this plugin.',
    'settings.back': 'Back to Project tracker',
    'mode.local': 'My projects',
    'mode.remote': 'Remote issues / PRs',
    'local.loading': 'Reading local git state…',
    'local.stat.total': 'Local repos',
    'local.stat.attention': 'Needs you',
    'local.stat.attention.hint': 'includes enabled rules (Settings)',
    'local.attention.behind': 'needs attention · behind upstream',
    'local.attention.noUpstream': 'needs attention · no upstream',
    'local.attention.stale': 'Stale',
    'local.attention.days': ' days',
    'local.stat.dirty': 'Uncommitted',
    'local.stat.ahead': 'Unpushed',
    'local.stat.noupstream': 'No upstream',
    'local.filter.attention': 'Needs attention',
    'local.filter.all': 'All',
    'local.filter.dirty': 'Uncommitted',
    'local.filter.ahead': 'Unpushed',
    'local.search': 'Filter local repos (name / path / remote)…',
    'local.empty.attention': 'All clean — nothing needs attention',
    'local.empty.all': 'No local git repositories found yet',
    'local.empty.hint': 'Add project roots in DSH Settings → My projects → "Local scan roots (localRoots)", e.g. D:\\Projects. Leave it empty to auto-read DSH workspaces and their parents.',
    'local.detail.none': 'Pick a repository on the left',
    'local.clean': 'Working tree clean',
    'local.changed': 'Uncommitted changes',
    'local.unpushed': 'Unpushed commits',
    'local.recent': 'Recent commits',
    'local.branches': 'Branches',
    'local.remote': 'Remote',
    'local.remote.none': 'No remote configured',
    'local.remote.open': 'Open remote issues / PRs',
    'local.action.copy': 'Copy path',
    'local.action.copyFailed': 'Copy failed — select the path manually:',
    'local.action.copied': 'Path copied to clipboard',
    'local.action.openFolder': 'Open in file manager',
    'local.action.opened': 'Opened in file manager',
    'local.action.openFailed': 'Could not open the file manager (DSH desktop open is unavailable)',
    'local.action.unsupported': 'This composition has no "open in file manager" capability (missing DSH desktopFiles service)',
    'local.remote.hint': 'Issues, PRs and milestones are a separate remote layer — open the "Remote issues / PRs" tab.',
    'local.noCommits': 'No commits yet',
    'local.noUpstream': 'No upstream',
    'local.dirty': 'Uncommitted',
    'local.ahead': 'Unpushed',
    'local.behind': 'Behind',
    'local.readonly': 'Local git is scanned for status only — no commit, push or working-tree changes. Remote Issue / PR writes are governed by the write policy (see the top of the Remote tab for the current state).',
    'local.scope': 'Scan scope',
    'local.unknownChange': 'change',
    'settings.localRoots': 'Local scan roots (localRoots)',
    'settings.localRoots.hint': 'Absolute directories to scan for "My projects": one per line. Leave empty to auto-use the DSH workspace list and their parent folders.',
    'settings.localRoots.example': 'One absolute directory per line, e.g. D:\\Projects or D:\\Projects\\work. Read-only scan: git status/log only, never commit, push or switch branches.',
    'settings.localAttention.title': 'Attention rules (local repos)',
    'settings.localAttention.hint': 'By default only uncommitted changes and unpushed commits need attention. The rules below are off / 0 by default — enable what you want.',
    'settings.localAttentionBehind': 'Flag behind-upstream repos',
    'settings.localAttentionBehind.hint': 'behind > 0 (local is behind origin) counts as needing attention.',
    'settings.localAttentionNoUpstream': 'Flag repos without upstream',
    'settings.localAttentionNoUpstream.hint': 'A repo with no configured upstream counts as needing attention.',
    'settings.localAttentionStaleDays': 'Flag repos with no commit for N days (0 = off)',
    'settings.localAttentionStaleDays.hint': 'Whole days since the last commit date; 0 disables it. Example: 30 means 30+ days without a commit needs attention. Max 3650.',
    'mode.tickets': 'Tickets',
    'mode.inbox': 'Waiting on me',
    'mode.review': 'Review',
    'review.title': 'Milestone progress',
    'review.loading': 'Collecting milestones…',
    'review.counts': 'Milestones',
    'review.overdue': 'Overdue',
    'review.empty': 'No matching milestones',
    'review.readonly': 'Read-only: cross-repo milestone progress across the repositories this account can see. It never edits milestones or writes remotely.',
    'digest.title': 'Weekly / standup digest',
    'digest.days': 'days',
    'digest.loading': 'Building the digest…',
    'digest.copy': 'Copy Markdown',
    'digest.preview': 'Digest Markdown preview',
    'digest.copied': 'Markdown copied to the clipboard',
    'digest.copyFailed': 'Copy failed — select the text in the preview box manually',
    'digest.readonly': 'Read-only: GitHub Search for the last N days of merged PRs, closed issues and PRs/issues I opened, rendered as Markdown. No remote writes, no notifications.',
    'inbox.loading': 'Collecting what is waiting on you…',
    'inbox.readonly': 'Read-only summary: issues assigned to me, PRs awaiting my review, and my PRs with failing CI. Nothing is assigned, reviewed or merged.',
    'inbox.bucket.assigned': 'Assigned to me',
    'inbox.bucket.reviewRequested': 'Review requested',
    'inbox.bucket.ciFailing': 'My PR — CI failing',
    'inbox.empty': 'Nothing here',
    'inbox.draft': 'draft',
    'tickets.title': 'Ticket queue',
    'tickets.hint': 'One ticket = one durable work order: the engine starts an independent DSH session + git worktree for it; the worker edits code, then the engine commits, optionally opens a draft PR and comments the result back on the issue. Off by default (ticketsEnabled).',
    'tickets.engine.off': 'Ticket engine is off (ticketsEnabled=false). Enable it in Settings → Ticket engine to view, create and run tickets.',
    'tickets.engine.on': 'Ticket engine enabled',
    'tickets.autoPr.on': 'Auto draft PR: on',
    'tickets.autoPr.off': 'Auto draft PR: off',
    'tickets.running': 'Running',
    'tickets.empty': 'No tickets yet',
    'tickets.empty.hint': 'Create a ticket below (platform, repo, title), or add the trigger label / @mention on an issue (needs ticketLabels / ticketMentions).',
    'tickets.state': 'State',
    'tickets.state.queued': 'Queued',
    'tickets.state.running': 'Running',
    'tickets.state.done': 'Done',
    'tickets.state.failed': 'Failed',
    'tickets.state.cancelled': 'Cancelled',
    'tickets.state.skipped': 'Skipped',
    'tickets.trigger.manual': 'Manual',
    'tickets.trigger.mention': '@mention',
    'tickets.trigger.label': 'Label',
    'tickets.new': 'New ticket',
    'tickets.new.title': 'Title',
    'tickets.new.body': 'Instruction (optional, Markdown)',
    'tickets.new.platform': 'Platform',
    'tickets.new.project': 'Repo (owner/repo)',
    'tickets.new.number': 'Issue number (optional)',
    'tickets.new.create': 'Create ticket',
    'tickets.new.createRun': 'Create and run',
    'tickets.detail': 'Ticket detail',
    'tickets.select': 'Pick a ticket on the left',
    'tickets.run': 'Run',
    'tickets.run.confirm': 'Approve and run',
    'tickets.cancel': 'Cancel',
    'tickets.retry': 'Retry',
    'tickets.poll': 'Scan triggers',
    'tickets.refresh': 'Refresh',
    'tickets.run.hint': 'Running starts an independent DSH session + git worktree in the background; you can cancel any time.',
    'tickets.detail.summary': 'Worker summary',
    'tickets.detail.history': 'History',
    'tickets.detail.error': 'Error',
    'tickets.detail.warning': 'Warning',
    'tickets.detail.session': 'Worker session',
    'tickets.detail.pr': 'PR',
    'tickets.detail.branch': 'Branch',
    'tickets.detail.created': 'Created',
    'tickets.detail.attempts': 'Attempts',
    'tickets.detail.worktree': 'Worktree',
    'tickets.detail.commits': 'Commits',
    'tickets.detail.sandbox': 'Worker sandbox',
    'tickets.detail.verify': 'Pre-commit verification',
    'tickets.detail.verify.ok': 'passed',
    'tickets.detail.verify.failed': 'failed',
    'tickets.approval.pending': 'Awaiting confirmation: this @mention ticket comes from an external comment and will not auto-run. Review the text (it becomes the worker’s raw request) before you press Run.',
    'tickets.flow.stage': 'Flow stage',
    'tickets.flow.stage.queued': 'Queued',
    'tickets.flow.stage.running': 'Running',
    'tickets.flow.stage.verification-failed': 'Verification failed',
    'tickets.flow.stage.awaiting-pr': 'Done, no PR yet',
    'tickets.flow.stage.pr-draft': 'Draft PR',
    'tickets.flow.stage.pr-blocked': 'PR not ready',
    'tickets.flow.stage.pr-ready': 'PR ready (advisory)',
    'tickets.flow.stage.pr-merged': 'PR merged',
    'tickets.flow.stage.cleaned': 'Cleaned',
    'tickets.flow.stage.failed': 'Failed',
    'tickets.flow.stage.cancelled': 'Cancelled',
    'tickets.flow.stage.skipped': 'Skipped',
    'tickets.flow.next': 'Next steps (advisory)',
    'tickets.flow.readiness': 'Merge readiness',
    'tickets.approval.badge': 'Needs approval',
    'tickets.settings.title': 'Ticket engine',
    'tickets.settings.hint': 'M2: label / @mention triggers → durable queue → per-ticket session + worktree → result comment / draft PR. All off by default.',
    'settings.ticketsEnabled': 'Enable ticket engine (ticketsEnabled)',
    'settings.ticketsEnabled.hint': 'When on, the Tickets page can create/run tickets and ticket_poll scans triggers. Off by default.',
    'settings.ticketAutoRun': 'Run on trigger (ticketAutoRun)',
    'settings.ticketAutoRun.hint': 'When the 60s poller finds a new ticket, start its worker session immediately (otherwise the ticket only queues until ticket_run or the Run button). @mention tickets come from external comment text and never auto-run: a person must confirm them with ticket_run / Run.',
    'settings.ticketAutoPr': 'Auto draft PR (ticketAutoPr)',
    'settings.ticketAutoPr.hint': 'After the worker commit, push the branch and open a draft PR. Requires writeEnabled; never auto-merges.',
    'settings.ticketVerifyCommand': 'Pre-commit acceptance command (ticketVerifyCommand)',
    'settings.ticketVerifyCommand.hint': 'Optional. After the worker ends and before the engine commits, run this command in the ticket worktree (through the shell); a non-zero exit fails the ticket with no commit/push. Empty means relying on the worker’s own tests.',
    'settings.ticketVerifyTimeoutSec': 'Acceptance command timeout (seconds, ticketVerifyTimeoutSec)',
    'settings.ticketVerifyTimeoutSec.hint': '10–3600 seconds, default 600. A timeout counts as verification failure.',
    'settings.ticketCleanup': 'Clean up worktree on done (ticketCleanup)',
    'settings.ticketCleanup.hint': 'After done, remove the ticket worktree and local ticket branch (only when a PR was opened/pushed, or there were no commits); unpushed commits without a PR are never discarded. Off by default.',
    'settings.ticketLabels': 'Label triggers (ticketLabels)',
    'settings.ticketLabels.hint': 'Comma separated; an open issue with one of these labels becomes a ticket on ticket_poll.',
    'settings.ticketMentions': '@mention triggers (ticketMentions)',
    'settings.ticketMentions.hint': 'Comma separated, e.g. @your-bot; issue comments containing it become tickets (own comments are skipped). Comment text is untrusted: the ticket only queues and never auto-runs; a person confirms it with Run. The worker is pinned to the workspace-write sandbox.',
    'settings.ticketRepos': 'Ticket repos (ticketRepos)',
    'settings.ticketRepos.hint': 'Comma or newline separated, owner/repo or github:owner/repo; empty means ticket_poll scans nothing.',
    'settings.ticketPreset': 'Worker preset (ticketPreset)',
    'settings.ticketPreset.hint': 'DSH agent preset for the worker session; default standard.',
    'settings.ticketTimeoutSec': 'Worker timeout (seconds, ticketTimeoutSec)',
    'settings.ticketTimeoutSec.hint': 'Max run time per ticket, 30–3600 seconds, default 1200. On timeout the worker is cancelled and the ticket fails.',
    'local.prefs.pin': 'Pin',
    'local.prefs.unpin': 'Unpin',
    'local.prefs.ignore': 'Ignore',
    'local.prefs.unignore': 'Unignore',
    'local.prefs.group': 'Group (optional)',
    'local.prefs.allGroups': 'All groups',
    'local.prefs.showIgnored': 'Show ignored',
    'local.prefs.hideIgnored': 'Hide ignored',
    'links.title': 'Current branch links',
    'links.hint': 'Look up the PRs and issues for the current branch on demand (read-only; never auto-fetches)',
    'links.find': 'Find links',
    'links.refresh': 'Look up again',
    'links.pulls': 'Linked PRs',
    'links.issues': 'Linked issues',
    'links.noPulls': 'No PR found for this branch',
    'links.noIssues': 'No linked issue found',
    'links.candidates': 'Candidates',
    'links.state.open': 'open',
    'links.state.closed': 'closed',
    'links.state.merged': 'merged',
    'changes.title': 'What changed since I last looked',
    'changes.firstRun': 'No baseline yet: click "Mark as seen" to record now, and new or updated items will show up here afterwards.',
    'changes.since': 'Since',
    'changes.items': 'changes',
    'changes.none': 'Nothing changed since your last look.',
    'changes.mark': 'Mark as seen',
    'changes.marked': 'Recorded the current time as the lastSeen cursor.',
    'changes.readonly': 'Read-only digest (GitHub inbox items newer than the cursor by updatedAt). "Mark as seen" only writes the local stateDir cursor — never GitHub or Gitee.',
  }

  var CSS = `
/* ─────────────────────────────────────────────────────────────
   项目追踪 · dsh-tracker — visual system
   Scoped to .dtr-root (hub) and .dtr-set-root (DSH Settings).
   All colours resolve from DSH alias tokens so light / dark both hold.
   ───────────────────────────────────────────────────────────── */
.dtr-root {
  --dtr-bg: var(--dsw-alias-bg-base, #ffffff);
  --dtr-surface: var(--dsw-alias-bg-layer-1, #ffffff);
  --dtr-well: color-mix(in srgb, var(--dtr-text) 4.5%, transparent);
  --dtr-well-strong: color-mix(in srgb, var(--dtr-text) 8%, transparent);
  --dtr-line: var(--dsw-alias-border-l2, rgba(20, 30, 50, 0.1));
  --dtr-line-soft: var(--dsw-alias-border-l1, rgba(20, 30, 50, 0.05));
  --dtr-line-strong: var(--dsw-alias-border-l3, rgba(20, 30, 50, 0.15));
  --dtr-text: var(--dsw-alias-label-primary, #0f1115);
  --dtr-text-2: var(--dsw-alias-label-secondary, #5d6675);
  --dtr-text-3: var(--dsw-alias-label-tertiary, #81858c);
  --dtr-accent: var(--dsw-alias-state-business-primary, #4176e6);
  --dtr-accent-soft: color-mix(in srgb, var(--dtr-accent) 9%, transparent);
  --dtr-accent-line: color-mix(in srgb, var(--dtr-accent) 34%, transparent);
  --dtr-ok: var(--dsw-alias-state-success-primary, #22c55e);
  --dtr-warn: var(--dsw-alias-state-warn-primary, #f59e0b);
  --dtr-err: var(--dsw-alias-state-error-primary, #ec1313);
  --dtr-idle: var(--dsw-alias-state-idle-primary, #adb2b8);
  --dtr-merged: #8a63d2;
  --dtr-ok-ink: color-mix(in srgb, var(--dtr-ok) 56%, var(--dtr-text));
  --dtr-warn-ink: color-mix(in srgb, var(--dtr-warn) 58%, var(--dtr-text));
  --dtr-err-ink: color-mix(in srgb, var(--dtr-err) 58%, var(--dtr-text));
  --dtr-merged-ink: color-mix(in srgb, var(--dtr-merged) 62%, var(--dtr-text));
  --dtr-primary-fill: var(--dsw-alias-button-primary-fill, #0f1115);
  --dtr-primary-hover: var(--dsw-alias-button-primary-hover, #43454a);
  --dtr-on-primary: var(--dsw-alias-label-primary-inverted, #ffffff);
  --dtr-hover: var(--dsw-alias-interactive-bg-hover, rgba(38, 49, 72, 0.06));
  --dtr-tab-active: color-mix(in srgb, var(--dtr-surface) 86%, var(--dtr-text));
  --dtr-mono: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  --dtr-font: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif);
  --dtr-radius-card: 16px;
  --dtr-radius: 12px;
  --dtr-shadow-sm: 0 1px 2px rgba(15, 17, 21, 0.04), 0 2px 8px -4px rgba(15, 17, 21, 0.06);
  --dtr-shadow-md: 0 1px 2px rgba(15, 17, 21, 0.04), 0 18px 40px -24px rgba(15, 17, 21, 0.22);
  position: relative;
  height: 100%;
  overflow: auto;
  box-sizing: border-box;
  padding: 0;
  background:
    radial-gradient(1100px 420px at 12% -10%, color-mix(in srgb, var(--dtr-accent) 9%, transparent), transparent 72%),
    radial-gradient(900px 380px at 94% -14%, color-mix(in srgb, var(--dtr-accent) 6%, transparent), transparent 70%),
    var(--dtr-bg);
  color: var(--dtr-text);
  font-family: var(--dtr-font);
  font-size: 13px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
.dtr-root *, .dtr-root *::before, .dtr-root *::after { box-sizing: border-box; }
.dtr-root button, .dtr-root input, .dtr-root select, .dtr-root textarea { font-family: inherit; }
.dtr-root button { -webkit-tap-highlight-color: transparent; }
.dtr-root a { color: var(--dtr-accent); text-decoration: none; }
.dtr-root a:hover { text-decoration: underline; }
.dtr-root :focus-visible { outline: 2px solid var(--dtr-accent); outline-offset: 2px; }
.dtr-root ::selection { background: color-mix(in srgb, var(--dtr-accent) 24%, transparent); }
.dtr-root ::-webkit-scrollbar { width: 10px; height: 10px; }
.dtr-root ::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--dtr-text) 16%, transparent); border-radius: 99px; border: 3px solid transparent; background-clip: content-box; }
.dtr-root ::-webkit-scrollbar-track { background: transparent; }

/* ── Shell ─────────────────────────────────────────────────── */
.dtr-shell { width: 100%; max-width: 1300px; margin: 0 auto; padding: 28px 32px 52px; }

/* ── Header ────────────────────────────────────────────────── */
.dtr-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 16px; }
.dtr-heading { display: flex; align-items: center; gap: 14px; min-width: 0; }
.dtr-brand {
  flex: none; width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center;
  color: var(--dtr-accent);
  background: linear-gradient(155deg, color-mix(in srgb, var(--dtr-accent) 16%, var(--dtr-surface)), color-mix(in srgb, var(--dtr-accent) 5%, var(--dtr-surface)));
  border: 1px solid color-mix(in srgb, var(--dtr-accent) 22%, var(--dtr-line));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), var(--dtr-shadow-sm);
}
.dtr-eyebrow { font-size: 10.5px; font-weight: 650; letter-spacing: 0.11em; text-transform: uppercase; color: var(--dtr-text-3); margin: 0 0 3px; }
.dtr-title { font-size: 28px; line-height: 1.16; font-weight: 700; letter-spacing: -0.025em; margin: 0; color: var(--dtr-text); }
.dtr-subtitle { color: var(--dtr-text-2); font-size: 13px; line-height: 1.5; margin-top: 4px; }
.dtr-header-actions { display: flex; align-items: center; gap: 8px; flex: none; padding-top: 4px; }

/* ── Buttons ───────────────────────────────────────────────── */
.dtr-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 13px;
  border-radius: 10px; border: 1px solid var(--dtr-line); background: var(--dtr-surface); color: var(--dtr-text);
  font-size: 12.5px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer;
  box-shadow: var(--dtr-shadow-sm);
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
}
.dtr-btn:hover { background: color-mix(in srgb, var(--dtr-text) 4%, var(--dtr-surface)); border-color: var(--dtr-line-strong); }
.dtr-btn:active { transform: translateY(0.5px); }
.dtr-btn.primary { background: var(--dtr-primary-fill); border-color: var(--dtr-primary-fill); color: var(--dtr-on-primary); font-weight: 600; box-shadow: 0 1px 2px rgba(15, 17, 21, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.08); }
.dtr-btn.primary:hover { background: var(--dtr-primary-hover); border-color: var(--dtr-primary-hover); color: var(--dtr-on-primary); }
.dtr-btn.danger { color: var(--dtr-err-ink); border-color: color-mix(in srgb, var(--dtr-err) 30%, var(--dtr-line)); background: transparent; box-shadow: none; }
.dtr-btn.danger:hover { background: color-mix(in srgb, var(--dtr-err) 9%, transparent); border-color: color-mix(in srgb, var(--dtr-err) 46%, var(--dtr-line)); color: var(--dtr-err-ink); }
.dtr-btn:disabled, .dtr-btn:disabled:hover { opacity: 0.42; cursor: default; background: var(--dtr-surface); border-color: var(--dtr-line); color: var(--dtr-text); box-shadow: none; transform: none; }
.dtr-btn.primary:disabled, .dtr-btn.primary:disabled:hover { background: var(--dtr-primary-fill); border-color: var(--dtr-primary-fill); color: var(--dtr-on-primary); }
.dtr-btn.danger:disabled { background: transparent; color: var(--dtr-err-ink); border-color: color-mix(in srgb, var(--dtr-err) 30%, var(--dtr-line)); }
.dtr-btn .dtr-glyph { flex: none; }
.dtr-glyph { display: inline-block; vertical-align: -2px; flex: none; }

/* ── Status chips ──────────────────────────────────────────── */
.dtr-status { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 16px; }
.dtr-chip {
  display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 999px;
  border: 1px solid var(--dtr-line); background: color-mix(in srgb, var(--dtr-surface) 72%, transparent);
  font-size: 11.5px; font-weight: 500; color: var(--dtr-text-2); white-space: nowrap;
  backdrop-filter: blur(6px);
}
.dtr-chip .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dtr-idle); flex: none; }
.dtr-chip.ok .dot { background: var(--dtr-ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dtr-ok) 16%, transparent); }
.dtr-chip.bad .dot { background: var(--dtr-err); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dtr-err) 16%, transparent); }
.dtr-chip.warn .dot { background: var(--dtr-warn); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dtr-warn) 16%, transparent); }
.dtr-chip.ok { color: color-mix(in srgb, var(--dtr-ok) 42%, var(--dtr-text)); }
.dtr-chip.bad { color: var(--dtr-err-ink); }

/* ── Layout / cards ────────────────────────────────────────── */
.dtr-grid { display: grid; grid-template-columns: 288px minmax(0, 1fr); gap: 20px; align-items: start; }
.dtr-card {
  background: var(--dtr-surface); border: 1px solid var(--dtr-line); border-radius: var(--dtr-radius-card);
  padding: 16px; min-width: 0; box-shadow: var(--dtr-shadow-md);
}
.dtr-card > h3 { margin: 2px 2px 11px; font-size: 11.5px; font-weight: 650; letter-spacing: 0.07em; text-transform: uppercase; color: var(--dtr-text-3); }
.dtr-root h3 { font-size: 12px; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dtr-text-3); margin: 22px 0 10px; }
.dtr-root .dtr-form > h3 { font-size: 13px; letter-spacing: -0.005em; text-transform: none; color: var(--dtr-text); margin: 0 0 12px; }
.dtr-root .dtr-ms-head h3 { margin: 0; }
.dtr-main { padding: 20px 22px 22px; }

/* ── Repositories sidebar ──────────────────────────────────── */
.dtr-repo {
  position: relative; display: block; width: 100%; text-align: left; border: 1px solid transparent; background: transparent;
  color: var(--dtr-text); padding: 9px 11px; border-radius: 12px; cursor: pointer; margin-bottom: 2px;
  transition: background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
}
.dtr-repo:hover { background: var(--dtr-hover); }
.dtr-repo.active {
  background: var(--dtr-accent-soft); border-color: var(--dtr-accent-line);
  box-shadow: inset 2px 0 0 var(--dtr-accent);
}
.dtr-repo .name { font-weight: 600; font-size: 13px; line-height: 1.4; overflow-wrap: anywhere; }
.dtr-repo.active .name { color: var(--dtr-text); }
.dtr-repo .meta { font-size: 11.5px; color: var(--dtr-text-3); margin-top: 4px; display: flex; align-items: center; flex-wrap: wrap; gap: 5px 6px; }

/* ── Badges ────────────────────────────────────────────────── */
.dtr-badge {
  display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 550; padding: 0 7px; height: 19px; line-height: 1;
  border-radius: 6px; background: var(--dtr-well); color: var(--dtr-text-2); margin-left: 6px; vertical-align: middle; letter-spacing: 0.005em;
}
.dtr-badge.github, .dtr-badge.gitee { background: var(--dtr-well); color: var(--dtr-text-2); font-weight: 550; }
.dtr-badge.github::before, .dtr-badge.gitee::before { content: ''; width: 6px; height: 6px; border-radius: 50%; flex: none; background: var(--dtr-text-2); }
.dtr-badge.gitee::before { background: var(--dtr-err); }
.dtr-badge.open { background: color-mix(in srgb, var(--dtr-ok) 13%, transparent); color: var(--dtr-ok-ink); }
.dtr-badge.closed { background: var(--dtr-well); color: var(--dtr-text-2); }
.dtr-badge.merged { background: color-mix(in srgb, var(--dtr-merged) 15%, transparent); color: var(--dtr-merged-ink); }
.dtr-repo .dtr-badge { margin-left: 2px; }
.dtr-repo .meta .dtr-badge { margin-left: 0; }

/* ── Tabs (segmented) ──────────────────────────────────────── */
.dtr-tabs {
  display: inline-flex; align-items: center; gap: 2px; padding: 3px; border-radius: 12px;
  border: 1px solid var(--dtr-line); background: color-mix(in srgb, var(--dtr-text) 4.5%, transparent);
  margin-bottom: 12px; max-width: 100%; overflow-x: auto;
}
.dtr-tab {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 14px; border: 0; border-radius: 9px;
  background: transparent; color: var(--dtr-text-2); font-size: 12.5px; font-weight: 500; white-space: nowrap; cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
}
.dtr-tab:hover { color: var(--dtr-text); }
.dtr-tab.active {
  background: var(--dtr-tab-active); color: var(--dtr-text); font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 17, 21, 0.12), 0 0 0 1px var(--dtr-line-soft);
}
.dtr-tab .dtr-glyph { opacity: 0.75; }
.dtr-tab.active .dtr-glyph { color: var(--dtr-accent); opacity: 1; }

/* ── Toolbar ───────────────────────────────────────────────── */
.dtr-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.dtr-toolbar .grow { flex: 1 1 auto; }
.dtr-toolbar .dtr-tabs { margin-bottom: 0; }
.dtr-toolbar .dtr-input { width: 236px; max-width: 100%; height: 32px; flex: 0 1 236px; }

/* ── Inputs ────────────────────────────────────────────────── */
.dtr-input, .dtr-select, .dtr-textarea {
  width: 100%; border: 1px solid var(--dtr-line); border-radius: 10px; background: var(--dtr-surface);
  color: var(--dtr-text); font-size: 13px; padding: 8px 10px; line-height: 1.4;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
}
.dtr-input::placeholder, .dtr-textarea::placeholder { color: var(--dtr-text-3); opacity: 1; }
.dtr-input:hover, .dtr-select:hover, .dtr-textarea:hover { border-color: var(--dtr-line-strong); }
.dtr-input:focus, .dtr-select:focus, .dtr-textarea:focus,
.dtr-input:focus-visible, .dtr-select:focus-visible, .dtr-textarea:focus-visible {
  outline: none; border-color: var(--dtr-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dtr-accent) 18%, transparent);
  background: var(--dtr-surface);
}
.dtr-input:disabled, .dtr-select:disabled, .dtr-textarea:disabled { opacity: 0.55; cursor: not-allowed; }
.dtr-textarea { min-height: 104px; resize: vertical; line-height: 1.6; padding: 9px 11px; }
.dtr-select { appearance: none; padding-right: 28px; cursor: pointer;
  background-image: linear-gradient(45deg, transparent 50%, var(--dtr-text-3) 50%), linear-gradient(135deg, var(--dtr-text-3) 50%, transparent 50%);
  background-position: calc(100% - 14px) calc(50% - 2px), calc(100% - 10px) calc(50% - 2px); background-size: 4px 4px, 4px 4px; background-repeat: no-repeat; }
.dtr-field { margin-bottom: 13px; }
.dtr-field > label { display: block; font-size: 12px; font-weight: 600; color: var(--dtr-text-2); margin-bottom: 5px; letter-spacing: 0.005em; }
.dtr-field .dtr-textarea { min-height: 120px; }

/* ── List / rows ───────────────────────────────────────────── */
.dtr-list { display: flex; flex-direction: column; gap: 8px; }
.dtr-row {
  display: flex; gap: 12px; align-items: flex-start; padding: 12px 14px; border: 1px solid var(--dtr-line); border-radius: 14px;
  background: var(--dtr-surface); cursor: pointer; text-align: left; width: 100%; color: inherit; font-size: 13px;
  transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
}
.dtr-row:hover { border-color: var(--dtr-accent-line); background: color-mix(in srgb, var(--dtr-accent) 3%, var(--dtr-surface)); box-shadow: var(--dtr-shadow-sm); }
.dtr-row:focus-visible { outline-offset: 1px; }
.dtr-row::after { content: '›'; align-self: center; flex: none; font-size: 19px; line-height: 1; color: var(--dtr-text-3); opacity: 0.6; margin-left: 2px; transition: transform 0.15s ease, color 0.15s ease, opacity 0.15s ease; }
.dtr-row:hover::after { color: var(--dtr-accent); opacity: 1; transform: translateX(2px); }
.dtr-row .num {
  flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 44px; height: 24px; padding: 0 8px;
  border-radius: 8px; border: 1px solid var(--dtr-line-soft); background: var(--dtr-well); color: var(--dtr-text-2);
  font-family: var(--dtr-mono); font-size: 11.5px; font-weight: 500; letter-spacing: -0.02em; margin-top: 1px; font-variant-numeric: tabular-nums;
}
.dtr-row .title { font-weight: 600; font-size: 14px; line-height: 1.42; letter-spacing: -0.006em; overflow-wrap: anywhere; color: var(--dtr-text); }
.dtr-row .meta { color: var(--dtr-text-3); font-size: 12px; line-height: 1.5; margin-top: 5px; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.dtr-row .meta .dtr-tag { color: var(--dtr-text-2); background: var(--dtr-well); border: 1px solid var(--dtr-line-soft); border-radius: 6px; padding: 0 6px; height: 19px; display: inline-flex; align-items: center; font-size: 11px; font-weight: 500; }
.dtr-row .meta .dtr-count { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; }
.dtr-row .meta .dtr-count .dtr-glyph { opacity: 0.8; }
.dtr-state { display: inline-flex; align-items: center; gap: 5px; font-weight: 500; }
.dtr-state-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dtr-idle); flex: none; }
.dtr-state.s-open { color: var(--dtr-ok-ink); }
.dtr-state.s-open .dtr-state-dot { background: var(--dtr-ok); }
.dtr-state.s-closed .dtr-state-dot { background: var(--dtr-idle); }
.dtr-state.s-merged { color: var(--dtr-merged-ink); }
.dtr-state.s-merged .dtr-state-dot { background: var(--dtr-merged); }

/* ── Row metadata details ─────────────────────────────────── */
.dtr-repos { display: flex; flex-direction: column; gap: 2px; }
.dtr-branch { display: inline-flex; align-items: center; gap: 4px; color: var(--dtr-text-3); font-size: 11.5px; }
.dtr-branch .dtr-glyph { opacity: 0.7; }
.dtr-tags { display: inline-flex; flex-wrap: wrap; gap: 4px; }
.dtr-time { color: var(--dtr-text-3); font-size: 11.5px; font-variant-numeric: tabular-nums; margin-left: auto; }
.dtr-milestone { display: inline-flex; align-items: center; gap: 4px; color: var(--dtr-text-2); font-size: 12px; }
.dtr-milestone .dtr-glyph { opacity: 0.7; }
.dtr-author { color: var(--dtr-text-2); font-size: 12px; font-weight: 500; }
.dtr-repo .dtr-branch { font-size: 11.5px; }

/* ── Milestone cards ──────────────────────────────────────── */
.dtr-ms-card { display: flex; gap: 16px; align-items: flex-start; justify-content: space-between; padding: 16px 18px; border-radius: 16px; box-shadow: var(--dtr-shadow-sm); }
.dtr-ms-body { flex: 1 1 auto; min-width: 0; }
.dtr-ms-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dtr-ms-icon { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 9px; background: var(--dtr-accent-soft); color: var(--dtr-accent); flex: none; }
.dtr-ms-title { font-size: 14px; font-weight: 650; letter-spacing: -0.005em; line-height: 1.4; }
.dtr-ms-desc { color: var(--dtr-text-2); font-size: 12.5px; line-height: 1.55; margin: 6px 0 0 36px; white-space: pre-wrap; }
.dtr-ms-meta { margin: 10px 0 8px 36px; gap: 4px 14px; }
.dtr-ms-card .dtr-bar { margin-left: 36px; }
.dtr-ms-meta .dtr-due { display: inline-flex; align-items: center; gap: 4px; }
.dtr-progress-label { font-variant-numeric: tabular-nums; }

/* ── Empty / loading ───────────────────────────────────────── */
.dtr-empty { color: var(--dtr-text-3); padding: 30px 12px; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; font-size: 12.5px; }
.dtr-empty-icon { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; background: var(--dtr-well); color: var(--dtr-text-3); }
.dtr-empty-text { line-height: 1.5; }
.dtr-loading { flex-direction: row; gap: 8px; padding: 22px 12px; }
.dtr-spinner { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--dtr-well-strong); border-top-color: var(--dtr-accent); animation: dtr-spin 0.7s linear infinite; flex: none; }
@keyframes dtr-spin { to { transform: rotate(360deg); } }

/* ── Banners ───────────────────────────────────────────────── */
.dtr-error { background: color-mix(in srgb, var(--dtr-err) 8%, transparent); border: 1px solid color-mix(in srgb, var(--dtr-err) 28%, transparent); color: var(--dtr-err-ink); padding: 10px 12px; border-radius: 12px; margin-bottom: 12px; white-space: pre-wrap; font-size: 12.5px; }
.dtr-note { background: color-mix(in srgb, var(--dtr-warn) 8%, transparent); border: 1px solid color-mix(in srgb, var(--dtr-warn) 26%, transparent); color: var(--dtr-warn-ink); padding: 10px 12px; border-radius: 12px; margin-bottom: 12px; font-size: 12.5px; line-height: 1.55; }

/* ── Detail surfaces ───────────────────────────────────────── */
.dtr-detail-head { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 10px; }
.dtr-detail-head > .dtr-btn:first-child {
  background: transparent; border-color: transparent; box-shadow: none; padding: 0 8px 0 4px; margin-left: -4px; color: var(--dtr-text-2); font-weight: 500;
}
.dtr-detail-head > .dtr-btn:first-child:hover { background: var(--dtr-hover); color: var(--dtr-text); }
.dtr-detail-head .dtr-badge { margin-left: 0; }
.dtr-detail-head .dtr-btn + .dtr-badge { margin-left: 2px; }
.dtr-repo-head { gap: 8px; margin-bottom: 14px; }
.dtr-repo-title { font-size: 19px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.3; overflow-wrap: anywhere; }
.dtr-repo-head .dtr-badge { margin-left: 0; }
.dtr-repo-head > a { display: inline-flex; align-items: center; height: 24px; padding: 0 6px; border-radius: 7px; color: var(--dtr-text-3); font-size: 12px; }
.dtr-repo-head > a:hover { background: var(--dtr-hover); color: var(--dtr-accent); text-decoration: none; }
.dtr-detail-title { font-size: 23px; line-height: 1.32; font-weight: 700; letter-spacing: -0.02em; margin: 6px 0 10px; overflow-wrap: anywhere; color: var(--dtr-text); }
.dtr-prose { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--dtr-well); border: 1px solid var(--dtr-line-soft); border-radius: 14px; padding: 15px 17px; max-height: 42vh; overflow: auto; font-size: 13.5px; line-height: 1.72; color: var(--dtr-text); }
.dtr-kv { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; color: var(--dtr-text-2); font-size: 12px; margin: 8px 0 12px; }
.dtr-kv .dtr-chip { height: 22px; padding: 0 8px; font-size: 11px; background: var(--dtr-well); border-color: transparent; }
.dtr-comments > h3, .dtr-root h3.dtr-section-title { font-size: 12px !important; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dtr-text-3); margin: 22px 0 10px !important; }
.dtr-comment { border: 1px solid var(--dtr-line); border-radius: 14px; padding: 11px 14px; margin-bottom: 8px; background: var(--dtr-surface); }
.dtr-comment .dtr-kv { margin: 0 0 5px; gap: 4px 10px; font-size: 11.5px; color: var(--dtr-text-3); }
.dtr-comment .dtr-prose { border: 0; padding: 0; background: transparent; max-height: 40vh; font-size: 13px; line-height: 1.68; }
.dtr-pre { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--dtr-well); border: 1px solid var(--dtr-line); border-radius: 14px; padding: 14px 16px; font-family: var(--dtr-mono); font-size: 12px; line-height: 1.6; max-height: 62vh; overflow: auto; margin: 0; }
.dtr-bar { height: 6px; border-radius: 999px; background: var(--dtr-well-strong); overflow: hidden; margin: 8px 0 4px; }
.dtr-bar > span { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, color-mix(in srgb, var(--dtr-ok) 72%, var(--dtr-accent)), var(--dtr-ok)); }

/* ── Forms ─────────────────────────────────────────────────── */
.dtr-form {
  border: 1px solid var(--dtr-line); border-radius: 16px; padding: 18px 18px 16px; margin-bottom: 14px;
  background: color-mix(in srgb, var(--dtr-accent) 3.5%, var(--dtr-surface));
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--dtr-surface) 70%, transparent);
}
.dtr-form > h3 { font-size: 13px !important; font-weight: 650; letter-spacing: -0.005em; margin: 0 0 12px !important; color: var(--dtr-text); }
.dtr-form .dtr-row-actions { margin-top: 14px; padding-top: 13px; border-top: 1px solid var(--dtr-line-soft); justify-content: flex-end; }
.dtr-form .dtr-field:last-of-type { margin-bottom: 0; }
.dtr-row-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin: 12px 0; }
.dtr-root label { cursor: pointer; }
.dtr-root input[type='checkbox'] { accent-color: var(--dtr-accent); width: 14px; height: 14px; cursor: pointer; }

/* ── Detail action panels ─────────────────────────────────── */
.dtr-detail > .dtr-prose { margin-bottom: 14px; }
.dtr-detail .dtr-row-actions { margin: 10px 0 14px; }
.dtr-comment-box { margin-top: 16px; }
.dtr-comment-box .dtr-row-actions { margin: 0; justify-content: flex-end; }
.dtr-action-panel { margin-top: 18px; padding-top: 2px; }
.dtr-action-panel.dtr-merge-panel .dtr-row-actions { padding: 10px 12px; border: 1px solid var(--dtr-line); border-radius: 12px; background: var(--dtr-well); margin-top: 8px; }
.dtr-detail > h3 .dtr-glyph, .dtr-comments > h3 .dtr-glyph { margin-right: 2px; opacity: 0.85; }
.dtr-pull-detail .dtr-pre { max-height: 40vh; }

/* ── Pager ─────────────────────────────────────────────────── */
.dtr-pager { display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: 16px; }
.dtr-pageinfo { color: var(--dtr-text-2); font-size: 12px; font-variant-numeric: tabular-nums; }
.dtr-pager .dtr-btn { height: 30px; box-shadow: none; }

/* ── Utilities ─────────────────────────────────────────────── */
.dtr-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* ─────────────────────────────────────────────────────────────
   DSH Settings section (same tokens, calmer column)
   ───────────────────────────────────────────────────────────── */
.dtr-root.dtr-set-root { max-width: 840px; margin: 0 auto; height: auto; overflow: visible; }
.dtr-set-shell { padding: 4px 2px 36px; }
.dtr-set-header { margin-bottom: 18px; }
.dtr-set-eyebrow { display: inline-flex; align-items: center; gap: 6px; font-size: 10.5px; font-weight: 650; letter-spacing: 0.11em; text-transform: uppercase; color: var(--dtr-text-3); margin-bottom: 6px; }
.dtr-set-title { font-size: 25px; line-height: 1.2; font-weight: 700; letter-spacing: -0.025em; margin: 0 0 5px; color: var(--dtr-text); }
.dtr-set-sub { font-size: 13px; line-height: 1.55; color: var(--dtr-text-2); margin: 0; max-width: 640px; }
.dtr-set-section { margin-top: 24px; }
.dtr-set-section-title { font-size: 12px; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dtr-text-3); margin: 0 0 5px; }
.dtr-set-section > .dtr-set-hint { margin: 0 0 10px; }
.dtr-set-card {
  background: var(--dtr-surface); border: 1px solid var(--dtr-line); border-radius: 16px; padding: 16px 18px;
  box-shadow: var(--dtr-shadow-sm); margin-top: 10px;
}
.dtr-set-row { display: flex; gap: 18px; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; }
.dtr-set-row-text { flex: 1 1 300px; min-width: 0; }
.dtr-set-label { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; font-size: 13px; font-weight: 600; line-height: 1.45; color: var(--dtr-text); }
.dtr-set-hint { font-size: 12px; line-height: 1.6; color: var(--dtr-text-2); margin-top: 3px; overflow-wrap: anywhere; }
.dtr-set-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-bottom: 4px; }
.dtr-set-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.dtr-set-field > .dtr-set-label { font-size: 12px; font-weight: 600; color: var(--dtr-text-2); }
.dtr-set-field .dtr-hint, .dtr-set-field > .dtr-set-hint { margin-top: 0; }
.dtr-set-card > .dtr-set-field { margin-top: 14px; }
.dtr-set-card > .dtr-set-grid + .dtr-set-field { margin-top: 12px; }
.dtr-set-token-state { flex: 1 1 280px; max-width: 330px; min-width: 220px; display: flex; flex-direction: column; gap: 8px; }
.dtr-set-token-state .dtr-set-field { gap: 0; }
.dtr-set-token-state .dtr-set-actions { margin-top: 0; }
.dtr-set-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
.dtr-set-divider { height: 1px; background: var(--dtr-line); margin: 16px 0; }
.dtr-set-toggle { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--dtr-text-2); cursor: pointer; margin-top: 12px; }
.dtr-set-row > .dtr-set-toggle { margin-top: 2px; }
.dtr-set-check { width: 16px !important; height: 16px !important; accent-color: var(--dtr-accent); cursor: pointer; flex: none; }
.dtr-set-msg { font-size: 12.5px; line-height: 1.55; padding: 10px 12px; border-radius: 12px; margin-bottom: 12px; border: 1px solid var(--dtr-line); background: var(--dtr-well); color: var(--dtr-text-2); overflow-wrap: anywhere; }
.dtr-set-msg.ok { background: color-mix(in srgb, var(--dtr-ok) 9%, transparent); border-color: color-mix(in srgb, var(--dtr-ok) 28%, transparent); color: var(--dtr-ok-ink); }
.dtr-set-msg.err { background: color-mix(in srgb, var(--dtr-err) 8%, transparent); border-color: color-mix(in srgb, var(--dtr-err) 28%, transparent); color: var(--dtr-err-ink); }
.dtr-set-pill { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; font-size: 10.5px; font-weight: 600; letter-spacing: 0.02em; background: var(--dtr-well); color: var(--dtr-text-2); }
.dtr-set-pill.ok { background: color-mix(in srgb, var(--dtr-ok) 13%, transparent); color: var(--dtr-ok-ink); }
.dtr-set-pill.muted { background: var(--dtr-well); color: var(--dtr-text-3); }
.dtr-set-code { font-family: var(--dtr-mono); font-size: 11.5px; background: var(--dtr-well); border: 1px solid var(--dtr-line-soft); border-radius: 5px; padding: 1px 5px; color: var(--dtr-text-2); overflow-wrap: anywhere; }
.dtr-set-textarea { min-height: 72px !important; resize: vertical; font-family: var(--dtr-mono); font-size: 12px; line-height: 1.6; }
.dtr-set-root .dtr-input { min-height: 34px; }
.dtr-set-root .dtr-input:focus-visible { outline: none; border-color: var(--dtr-accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dtr-accent) 18%, transparent); }
.dtr-set-toggle input[type='checkbox'] { accent-color: var(--dtr-accent); }

/* ── Responsive ────────────────────────────────────────────── */
@media (max-width: 980px) {
  .dtr-shell { padding: 22px 20px 44px; }
  .dtr-grid { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .dtr-header { flex-wrap: wrap; }
}
@media (max-width: 640px) {
  .dtr-shell { padding: 18px 14px 36px; }
  .dtr-header { margin-bottom: 12px; }
  .dtr-heading { gap: 10px; }
  .dtr-brand { width: 38px; height: 38px; border-radius: 11px; }
  .dtr-title { font-size: 23px; }
  .dtr-subtitle { font-size: 12.5px; }
  .dtr-grid { gap: 12px; }
  .dtr-card { padding: 14px; border-radius: 14px; }
  .dtr-main { padding: 16px 14px 16px; }
  .dtr-detail-title { font-size: 20px; }
  .dtr-repo-title { font-size: 17px; }
  .dtr-toolbar .dtr-input { flex: 1 1 100%; width: 100%; }
  .dtr-row { padding: 11px 12px; gap: 10px; }
  .dtr-row::after { display: none; }
  .dtr-row .num { min-width: 40px; }
  .dtr-set-grid { grid-template-columns: minmax(0, 1fr); }
  .dtr-set-title { font-size: 22px; }
  .dtr-set-token-state { max-width: none; flex-basis: 100%; }
  .dtr-form { padding: 14px 13px 13px; }
  .dtr-form .dtr-row-actions { justify-content: stretch; }
  .dtr-form .dtr-row-actions .dtr-btn { flex: 1 1 auto; }
  .dtr-pager { gap: 8px; flex-wrap: wrap; }
}

@media (prefers-reduced-motion: reduce) {
  .dtr-root *, .dtr-root *::before, .dtr-root *::after { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; transition-duration: 0.001ms !important; }
  .dtr-spinner { animation: none; border-top-color: var(--dtr-accent); }
}

/* ── Mode switch: local-first "My projects" ─────────────────── */
.dtr-modebar { display: inline-flex; gap: 3px; padding: 4px; margin: 2px 0 16px; border-radius: 12px;
  background: color-mix(in srgb, var(--dtr-text) 5%, transparent); border: 1px solid var(--dtr-line-soft); }
.dtr-modebtn { appearance: none; border: 1px solid transparent; background: transparent; color: var(--dtr-text-2);
  font-size: 12.5px; font-weight: 600; padding: 7px 15px; border-radius: 9px; cursor: pointer; white-space: nowrap;
  transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease; }
.dtr-modebtn:hover { color: var(--dtr-text); }
.dtr-modebtn.active { background: var(--dtr-surface); color: var(--dtr-text); border-color: var(--dtr-line);
  box-shadow: var(--dtr-shadow-sm); }

/* ── Local workbench ─────────────────────────────────────────── */
.dtr-local { display: flex; flex-direction: column; gap: 14px; }
.dtr-stats { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; }
.dtr-stat { background: var(--dtr-surface); border: 1px solid var(--dtr-line); border-radius: 14px; padding: 13px 15px 12px;
  box-shadow: var(--dtr-shadow-sm); min-width: 0; }
.dtr-stat.alert { border-color: color-mix(in srgb, var(--dtr-warn) 36%, var(--dtr-line));
  background: color-mix(in srgb, var(--dtr-warn) 5%, var(--dtr-surface)); }
.dtr-stat-num { font-size: 24px; font-weight: 700; letter-spacing: -0.03em; line-height: 1.1; color: var(--dtr-text);
  font-variant-numeric: tabular-nums; }
.dtr-stat.alert .dtr-stat-num { color: var(--dtr-warn-ink); }
.dtr-stat-label { font-size: 11.5px; color: var(--dtr-text-2); margin-top: 3px; font-weight: 550; }
.dtr-stat-hint { font-size: 10.5px; color: var(--dtr-text-3); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtr-lgrid { display: grid; grid-template-columns: 340px minmax(0, 1fr); gap: 18px; align-items: start; }
.dtr-lside { padding: 15px 14px 14px; }
.dtr-lside-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin: 0 2px 10px; }
.dtr-lside-head h3 { margin: 0; }
.dtr-lcount { font-size: 11px; color: var(--dtr-text-3); font-variant-numeric: tabular-nums; }
.dtr-lfilter { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 9px; }
.dtr-lfilter-btn { appearance: none; border: 1px solid var(--dtr-line); background: transparent; color: var(--dtr-text-2);
  font-size: 11px; font-weight: 550; padding: 4px 9px; border-radius: 999px; cursor: pointer; white-space: nowrap; }
.dtr-lfilter-btn:hover { border-color: var(--dtr-line-strong); color: var(--dtr-text); }
.dtr-lfilter-btn.active { background: var(--dtr-accent-soft); border-color: var(--dtr-accent-line); color: var(--dtr-text); }
.dtr-lrepos { display: flex; flex-direction: column; gap: 2px; }
.dtr-lrepo { display: block; width: 100%; text-align: left; border: 1px solid transparent; background: transparent; color: var(--dtr-text);
  padding: 9px 10px; border-radius: 12px; cursor: pointer; transition: background 0.15s ease, border-color 0.15s ease; }
.dtr-lrepo:hover { background: var(--dtr-hover); }
.dtr-lrepo.active { background: var(--dtr-accent-soft); border-color: var(--dtr-accent-line); box-shadow: inset 2px 0 0 var(--dtr-accent); }
.dtr-lrepo-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.dtr-lrepo-name { font-size: 13px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtr-lrepo-date { font-size: 10.5px; color: var(--dtr-text-3); flex: none; font-variant-numeric: tabular-nums; }
.dtr-lrepo-meta { display: flex; align-items: center; gap: 8px; margin-top: 2px; font-size: 11px; color: var(--dtr-text-2); min-width: 0; }
.dtr-lrepo-branch { display: inline-flex; align-items: center; gap: 3px; font-family: var(--dtr-mono); font-size: 10.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtr-lrepo-host { color: var(--dtr-text-3); font-size: 10.5px; flex: none; }
.dtr-lrepo-flags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 5px; }
.dtr-lrepo-subject { font-size: 11px; color: var(--dtr-text-3); margin-top: 5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtr-lbadge { display: inline-flex; align-items: center; gap: 3px; font-size: 10.5px; font-weight: 600; line-height: 1; padding: 3px 7px; border-radius: 999px;
  border: 1px solid var(--dtr-line); color: var(--dtr-text-2); background: color-mix(in srgb, var(--dtr-surface) 70%, transparent); white-space: nowrap; }
.dtr-lbadge.clean { color: var(--dtr-ok-ink); border-color: color-mix(in srgb, var(--dtr-ok) 26%, var(--dtr-line)); }
.dtr-lbadge.dirty { color: var(--dtr-warn-ink); border-color: color-mix(in srgb, var(--dtr-warn) 36%, var(--dtr-line)); background: color-mix(in srgb, var(--dtr-warn) 8%, transparent); }
.dtr-lbadge.ahead { color: color-mix(in srgb, var(--dtr-accent) 60%, var(--dtr-text)); border-color: var(--dtr-accent-line); background: var(--dtr-accent-soft); }
.dtr-lbadge.muted { color: var(--dtr-text-2); }
.dtr-ldetail { padding: 20px 22px 22px; }
.dtr-ldetail-head { margin-bottom: 8px; }
.dtr-ldetail-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dtr-ldetail-name { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
.dtr-ldetail-path { margin-top: 3px; font-family: var(--dtr-mono); font-size: 10.5px; color: var(--dtr-text-3); overflow-wrap: anywhere; }
.dtr-ldetail-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin-top: 8px; }
.dtr-ldetail-slug { font-family: var(--dtr-mono); font-size: 11px; color: var(--dtr-text-3); margin-left: 3px; }
.dtr-ldetail-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 12px; }
.dtr-ldetail-remote-hint { font-size: 11px; color: var(--dtr-text-3); }
.dtr-lsec { border-top: 1px solid var(--dtr-line-soft); margin-top: 16px; padding-top: 13px; }
.dtr-lsec-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 8px; }
.dtr-lsec-head h4 { margin: 0; font-size: 12px; font-weight: 650; letter-spacing: 0.04em; text-transform: uppercase; color: var(--dtr-text-3); }
.dtr-lsec-count { font-size: 11px; color: var(--dtr-text-3); font-variant-numeric: tabular-nums; }
.dtr-lzero { margin: 0; font-size: 12px; color: var(--dtr-text-3); }
.dtr-filelist, .dtr-commits { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.dtr-file { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 8px; font-size: 12px; min-width: 0; }
.dtr-file:hover { background: var(--dtr-hover); }
.dtr-codechip { flex: none; font-family: var(--dtr-mono); font-size: 9.5px; font-weight: 700; letter-spacing: 0.03em; padding: 2px 5px; border-radius: 5px;
  border: 1px solid var(--dtr-line); color: var(--dtr-text-2); min-width: 34px; text-align: center; }
.dtr-codechip.mod { color: var(--dtr-warn-ink); border-color: color-mix(in srgb, var(--dtr-warn) 32%, var(--dtr-line)); }
.dtr-codechip.new { color: var(--dtr-ok-ink); border-color: color-mix(in srgb, var(--dtr-ok) 30%, var(--dtr-line)); }
.dtr-codechip.del { color: var(--dtr-err-ink); border-color: color-mix(in srgb, var(--dtr-err) 30%, var(--dtr-line)); }
.dtr-codechip.ren { color: color-mix(in srgb, var(--dtr-accent) 60%, var(--dtr-text)); border-color: var(--dtr-accent-line); }
.dtr-file-name { flex: 1 1 auto; min-width: 0; font-family: var(--dtr-mono); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtr-filediff { flex: none; font-family: var(--dtr-mono); font-size: 10.5px; display: inline-flex; gap: 5px; }
.dtr-filediff .plus { color: var(--dtr-ok-ink); }
.dtr-filediff .minus { color: var(--dtr-err-ink); }
.dtr-commits li { display: flex; align-items: baseline; gap: 8px; padding: 5px 8px; border-radius: 8px; font-size: 12px; }
.dtr-commits li:hover { background: var(--dtr-hover); }
.dtr-commits code { flex: none; font-family: var(--dtr-mono); font-size: 10.5px; color: var(--dtr-accent); background: var(--dtr-accent-soft);
  padding: 1px 5px; border-radius: 5px; }
.dtr-commit-subject { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dtr-commit-meta { flex: none; font-size: 10.5px; color: var(--dtr-text-3); }
.dtr-branch-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.dtr-branchchip { font-family: var(--dtr-mono); font-size: 10.5px; padding: 3px 8px; border-radius: 999px; border: 1px solid var(--dtr-line);
  color: var(--dtr-text-2); background: color-mix(in srgb, var(--dtr-surface) 70%, transparent); }
.dtr-branchchip.current { color: var(--dtr-text); border-color: var(--dtr-accent-line); background: var(--dtr-accent-soft); font-weight: 600; }
.dtr-remoteurl { display: inline-block; font-family: var(--dtr-mono); font-size: 11px; color: var(--dtr-text-2); overflow-wrap: anywhere; }
.dtr-lnote { margin: 2px 2px 0; font-size: 11px; color: var(--dtr-text-3); }

@media (max-width: 1040px) {
  .dtr-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .dtr-lgrid { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .dtr-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dtr-shell { padding: 18px 14px 40px; }
  .dtr-modebar { width: 100%; }
  .dtr-modebtn { flex: 1 1 0; }
}

/* CI checks, submitted reviews, inline review comments */
.dtr-checks, .dtr-reviews, .dtr-inline-reviews { margin-top: 18px; }
.dtr-checks h3, .dtr-reviews h3, .dtr-inline-reviews h3 { font-size: 14px; margin: 0 0 8px; display: flex; align-items: center; gap: 6px; }
.dtr-check-list, .dtr-review-list, .dtr-review-comments { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.dtr-check { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border: 1px solid var(--dtr-border); border-radius: 8px; font-size: 12px; }
.dtr-check-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--dtr-text-3); }
.dtr-check-dot.success { background: #2da44e; }
.dtr-check-dot.failure { background: #cf222e; }
.dtr-check-dot.pending { background: #d29922; }
.dtr-check-name { font-weight: 600; }
.dtr-check-state { color: var(--dtr-text-3); }
.dtr-check-state.failure { color: #cf222e; }
.dtr-check-state.success { color: #2da44e; }
.dtr-check a, .dtr-review-comment a { margin-left: auto; font-size: 12px; }
.dtr-review { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border: 1px solid var(--dtr-border); border-radius: 8px; font-size: 12px; flex-wrap: wrap; }
.dtr-review-body { color: var(--dtr-text-2); white-space: pre-wrap; }
.dtr-review-comment { border: 1px solid var(--dtr-border); border-radius: 8px; padding: 8px 10px; }
.dtr-inline-path { font-family: var(--dtr-mono, ui-monospace, monospace); font-size: 11px; }
.dtr-review-comment .dtr-comment-body { margin-top: 4px; white-space: pre-wrap; font-size: 12px; }
.dtr-inline-form { margin-top: 10px; padding: 10px; border: 1px dashed var(--dtr-border); border-radius: 8px; }
.dtr-inbox-row { text-decoration: none; }
.dtr-root a.dtr-inbox-row:hover { text-decoration: none; }
.dtr-inbox-body { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.dtr-inbox-body .title { display: block; }
.dtr-inbox-body .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.dtr-links { display: flex; flex-direction: column; gap: 4px; }
.dtr-link-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 6px 8px; border-radius: 8px; border: 1px solid var(--dtr-line-soft); color: var(--dtr-text); text-decoration: none; }
.dtr-root a.dtr-link-row:hover { text-decoration: none; background: var(--dtr-well); }
.dtr-link-title { flex: 1; min-width: 140px; font-weight: 550; }
.dtr-link-branch { color: var(--dtr-text-3); font-size: 11px; }
.dtr-local-links .dtr-lsec-head { justify-content: space-between; }
.dtr-ms-row { border: 1px solid var(--dtr-line-soft); border-radius: 10px; padding: 8px 10px; display: flex; flex-direction: column; gap: 5px; }
.dtr-ms-row-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.dtr-ms-row-title { font-weight: 600; color: var(--dtr-text); text-decoration: none; }
.dtr-ms-row-meta { color: var(--dtr-text-3); font-size: 11px; }
.dtr-digest-md { width: 100%; font-family: var(--dtr-mono, ui-monospace, monospace); font-size: 12px; line-height: 1.5; resize: vertical; }
.dtr-prefs { display: flex; flex-direction: column; gap: 4px; }
.dtr-prefs-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.dtr-prefs-group { width: 150px; }
.dtr-prefs-filter { flex-wrap: wrap; }
`

  function EntryIcon(props) {
    var size = typeof props.size === 'number' ? props.size : 18
    return h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
      h('rect', { key: 1, x: 3, y: 4, width: 18, height: 16, rx: 3 }),
      h('path', { key: 2, d: 'M3 9h18' }),
      h('path', { key: 3, d: 'M8 13h3M8 16h6' }),
      h('circle', { key: 4, cx: 17.5, cy: 6.5, r: 0.6, fill: 'currentColor' }))
  }

  function Glyph(props) {
    var size = typeof props.size === 'number' ? props.size : 14
    var name = props.name
    var kids = []
    if (name === 'refresh') kids = [h('path', { key: 1, d: 'M20 11a8 8 0 1 0-2.2 6.4' }), h('path', { key: 2, d: 'M20 4.5V11h-6.5' })]
    else if (name === 'plus') kids = [h('path', { key: 1, d: 'M12 5v14M5 12h14' })]
    else if (name === 'search') kids = [h('circle', { key: 1, cx: 10.8, cy: 10.8, r: 6.3 }), h('path', { key: 2, d: 'M15.6 15.6L20.5 20.5' })]
    else if (name === 'comment') kids = [h('path', { key: 1, d: 'M20 11.6a7.4 7.4 0 0 1-10.4 6.7L4.5 19.6l1.4-4.7A7.4 7.4 0 1 1 20 11.6z' })]
    else if (name === 'issue') kids = [h('circle', { key: 1, cx: 12, cy: 12, r: 8.2 }), h('circle', { key: 2, cx: 12, cy: 12, r: 2.2, fill: 'currentColor', stroke: 'none' })]
    else if (name === 'milestone') kids = [h('path', { key: 1, d: 'M5.5 21V3.5' }), h('path', { key: 2, d: 'M5.5 4.5h11.2l-2.1 3.3 2.1 3.3H5.5' })]
    else if (name === 'pull') kids = [h('circle', { key: 1, cx: 6.5, cy: 6, r: 2.2 }), h('circle', { key: 2, cx: 6.5, cy: 18, r: 2.2 }), h('circle', { key: 3, cx: 17.5, cy: 18, r: 2.2 }), h('path', { key: 4, d: 'M6.5 8.2v7.6M17.5 15.8V8a2 2 0 0 0-2-2h-4.2M9.3 3.8L7.2 6l2.1 2.2' })]
    else if (name === 'back') kids = [h('path', { key: 1, d: 'M14.5 5.5L8 12l6.5 6.5' })]
    else if (name === 'external') kids = [h('path', { key: 1, d: 'M10 5H5.5v13.5H19V14' }), h('path', { key: 2, d: 'M14.5 4.5h5v5M19.5 4.5L11 13' })]
    else if (name === 'branch') kids = [h('circle', { key: 1, cx: 7, cy: 5.5, r: 2.1 }), h('circle', { key: 2, cx: 7, cy: 18.5, r: 2.1 }), h('circle', { key: 3, cx: 17, cy: 8, r: 2.1 }), h('path', { key: 4, d: 'M7 7.6v8.8M17 10.1v.9a4 4 0 0 1-4 4H9' })]
    else if (name === 'inbox') kids = [h('path', { key: 1, d: 'M4 13.5L6.4 5h11.2L20 13.5V19H4z' }), h('path', { key: 2, d: 'M4 13.5h4.2l1.4 2.8h4.8l1.4-2.8H20' })]
    else if (name === 'push') kids = [h('path', { key: 1, d: 'M12 15.5V4.5M7.5 9L12 4.5 16.5 9' }), h('path', { key: 2, d: 'M5 15.5v3h14v-3' })]
    else if (name === 'review') kids = [h('circle', { key: 1, cx: 12, cy: 12, r: 8.2 }), h('path', { key: 2, d: 'M8.2 12.3l2.6 2.6 5-5.2' })]
    else if (name === 'merge') kids = [h('circle', { key: 1, cx: 6.5, cy: 6, r: 2.2 }), h('circle', { key: 2, cx: 6.5, cy: 18, r: 2.2 }), h('circle', { key: 3, cx: 17.5, cy: 18, r: 2.2 }), h('path', { key: 4, d: 'M6.5 8.2v7.6M17.5 15.8V9.5a3.5 3.5 0 0 0-3.5-3.5h-4' }), h('path', { key: 5, d: 'M12 3.5L9.5 6 12 8.5' })]
    else if (name === 'check') kids = [h('path', { key: 1, d: 'M4.5 12.5l4.6 4.6L19.5 6.6' })]
    return h('svg', { className: 'dtr-glyph', viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' }, kids)
  }

  /** Empty / loading placeholder. Loading gets a spinner; empty gets a quiet icon. */
  function Empty(props) {
    if (props.loading) return h('div', { className: 'dtr-empty dtr-loading', role: 'status' }, h('span', { className: 'dtr-spinner', 'aria-hidden': 'true' }), h('span', { className: 'dtr-empty-text' }, props.children))
    return h('div', { className: 'dtr-empty' },
      h('span', { className: 'dtr-empty-icon', 'aria-hidden': 'true' }, h(Glyph, { name: props.icon || 'inbox', size: 20 })),
      h('span', { className: 'dtr-empty-text' }, props.children))
  }

  /** State label with a quiet status dot, tone-driven by the state value. */
  function StateMark(props) {
    return h('span', { className: 'dtr-state s-' + String(props.state || 'idle').toLowerCase() }, h('span', { className: 'dtr-state-dot', 'aria-hidden': 'true' }), props.children)
  }

  function Badge(props) {
    return h('span', { className: 'dtr-badge ' + (props.tone || '') }, props.children)
  }

  function ErrorBanner(props) {
    if (!props.error) return null
    return h('div', { className: 'dtr-error', role: 'alert' }, String(props.error.message || props.error))
  }

  function PlatformBadge(props) {
    return h(Badge, { tone: props.platform }, props.platform === 'github' ? 'GitHub' : props.platform === 'gitee' ? 'Gitee' : props.platform)
  }

  /** A tiny segmented filter: [{value,label,active}], onChange(value). */
  function Segmented(props) {
    return h('div', { className: 'dtr-tabs', role: 'tablist' },
      props.options.map(function (opt) {
        return h('button', { key: opt.value, type: 'button', role: 'tab', 'aria-selected': opt.active, disabled: props.busy, className: 'dtr-tab' + (opt.active ? ' active' : ''), onClick: function () { props.onChange(opt.value) } }, opt.label)
      }))
  }

  /** Capability lookup from /status; an older host without capabilities falls back to showing the control. */
  function hasCap(caps, group, name) {
    if (!caps) return true
    return !!(caps[group] && caps[group].indexOf(name) !== -1)
  }

  /** Previous / next cursor for a paginated list. page = {number, nextPage}; total is optional. */
  function Pager(props) {
    var pg = props.page || { number: 1, nextPage: null }
    var num = pg.number || 1
    if (num <= 1 && !pg.nextPage) return null
    return h('div', { className: 'dtr-pager' },
      h('button', { type: 'button', className: 'dtr-btn', disabled: props.busy || num <= 1, onClick: function () { props.onPage(num - 1) } }, '← ' + t('page.prev')),
      h('span', { className: 'dtr-pageinfo' }, pageLabel(num) + (pg.total !== null && pg.total !== undefined ? ' · ' + pg.total : '')),
      h('button', { type: 'button', className: 'dtr-btn', disabled: props.busy || !pg.nextPage, onClick: function () { props.onPage(num + 1) } }, t('page.next') + ' →'))
  }

  /** Conversation comments for an issue or a pull request, with load-more paging. */
  function Comments(props) {
    var dataHook = React.useState(null)
    var data = dataHook[0]
    var setData = dataHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var busyHook = React.useState(false)
    var busy = busyHook[0]
    var setBusy = busyHook[1]
    var path = props.kind === 'pull' ? 'pull/comments' : 'issue/comments'

    var load = React.useCallback(function (pageNum, append) {
      setBusy(true)
      setError(null)
      api(withParams(path, { platform: props.platform, project: props.project, number: props.number, page: pageNum, limit: 30 })).then(function (value) {
        setBusy(false)
        if (append) {
          setData(function (prev) { return { items: (prev ? prev.items : []).concat(value.items), page: { number: pageNum, nextPage: value.page.nextPage, total: value.page.total } } })
        } else {
          setData({ items: value.items, page: { number: pageNum, nextPage: value.page.nextPage, total: value.page.total } })
        }
      }).catch(function (err) { setError(err); setBusy(false) })
    }, [path, props.platform, props.project, props.number])

    React.useEffect(function () { setData(null); load(1, false) }, [load, props.reloadToken])

    if (props.caps && !hasCap(props.caps, props.kind === 'pull' ? 'pulls' : 'issues', 'comments')) return null
    return h('div', { className: 'dtr-comments' },
      h('h3', { style: { fontSize: '13px', margin: '14px 0 8px' } }, h(Glyph, { name: 'comment', size: 14 }), ' ', t('comments') + (typeof props.count === 'number' ? ' (' + props.count + ')' : '')),
      h(ErrorBanner, { error: error }),
      data && data.items.length === 0 ? h(Empty, { icon: 'comment' }, t('comments.empty')) : null,
      data ? data.items.map(function (c) {
        return h('div', { key: c.id, className: 'dtr-comment' },
          h('div', { className: 'dtr-kv' },
            c.author ? h('span', { style: { fontWeight: 600 } }, c.author.login) : null,
            c.createdAt ? h('span', null, shortTime(c.createdAt)) : null,
            c.path ? h('span', null, c.path) : null,
            c.webUrl ? h('a', { href: c.webUrl, target: '_blank', rel: 'noreferrer', 'aria-label': 'GitHub / Gitee ↗' }, h(Glyph, { name: 'external', size: 13 })) : null),
          h('div', { className: 'dtr-prose' }, c.body))
      }) : null,
      data && data.page.nextPage ? h('div', { className: 'dtr-row-actions' },
        h('button', { type: 'button', className: 'dtr-btn', disabled: busy, onClick: function () { load(data.page.nextPage, true) } }, t('comments.more'))) : null)
  }

  /** Issues tab: paged list, search, create, detail, edit, comments. */
  function IssuesView(props) {
    var project = props.project
    var platform = project.platform
    var path = project.path
    var caps = props.caps
    var stateHook = React.useState('open')
    var state = stateHook[0]
    var setState = stateHook[1]
    var pageHook = React.useState(1)
    var page = pageHook[0]
    var setPage = pageHook[1]
    var listHook = React.useState(null)
    var list = listHook[0]
    var setList = listHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var busyHook = React.useState(false)
    var busy = busyHook[0]
    var setBusy = busyHook[1]
    var showFormHook = React.useState(false)
    var showForm = showFormHook[0]
    var setShowForm = showFormHook[1]
    var draftHook = React.useState({ title: '', body: '', labels: '', assignee: '', milestone: '' })
    var draft = draftHook[0]
    var setDraft = draftHook[1]
    var selectedHook = React.useState(null)
    var selected = selectedHook[0]
    var setSelected = selectedHook[1]
    var detailHook = React.useState(null)
    var detail = detailHook[0]
    var setDetail = detailHook[1]
    var commentHook = React.useState('')
    var comment = commentHook[0]
    var setComment = commentHook[1]
    var searchHook = React.useState('')
    var search = searchHook[0]
    var setSearch = searchHook[1]
    var queryHook = React.useState('')
    var query = queryHook[0]
    var setQuery = queryHook[1]
    var editingHook = React.useState(false)
    var editing = editingHook[0]
    var setEditing = editingHook[1]
    var editHook = React.useState({ title: '', body: '', state: 'open', labels: '', assignee: '', milestone: '' })
    var editDraft = editHook[0]
    var setEditDraft = editHook[1]
    var reloadHook = React.useState(0)
    var reloadToken = reloadHook[0]
    var setReloadToken = reloadHook[1]

    var loadSeq = React.useRef(0)
    var load = React.useCallback(function () {
      var seq = ++loadSeq.current
      setBusy(true)
      setError(null)
      api(withParams('issues', { platform: platform, project: path, state: state, q: query, page: page, limit: 25 })).then(function (result) {
        if (seq !== loadSeq.current) return
        setList(result)
        setBusy(false)
      }).catch(function (err) { if (seq !== loadSeq.current) return; setError(err); setBusy(false) })
    }, [platform, path, state, query, page])

    React.useEffect(function () { load() }, [load])
    React.useEffect(function () { setSelected(null); setDetail(null); setEditing(false); setPage(1) }, [platform, path])

    var openSeq = React.useRef(0)
    function openIssue(issue) {
      var seq = ++openSeq.current
      setSelected(issue.number)
      setDetail(null)
      setEditing(false)
      setError(null)
      setReloadToken(function (n) { return n + 1 })
      api(withParams('issue', { platform: platform, project: path, number: issue.number })).then(function (full) {
        if (seq === openSeq.current) setDetail(full)
      }).catch(function (err) { if (seq === openSeq.current) setError(err) })
    }

    function splitList(value) {
      return String(value || '').split(',').map(function (s) { return s.trim() }).filter(Boolean)
    }

    function submitCreate() {
      if (!draft.title.trim()) { setError(new Error(t('issues.title') + ' ' + t('error'))); return }
      setBusy(true)
      setError(null)
      var payload = {
        platform: platform, project: path, title: draft.title.trim(), body: draft.body,
        labels: draft.labels ? splitList(draft.labels) : undefined,
        assignee: draft.assignee.trim() || undefined,
        milestone: draft.milestone.trim() ? Number(draft.milestone.trim()) : undefined
      }
      api('issue/create', { method: 'POST', body: payload }).then(function () {
        setDraft({ title: '', body: '', labels: '', assignee: '', milestone: '' })
        setShowForm(false)
        setBusy(false)
        load()
      }).catch(function (err) { setError(err); setBusy(false) })
    }

    function startEdit() {
      if (!detail) return
      setEditDraft({
        title: detail.title || '',
        body: detail.body || '',
        state: detail.state || 'open',
        labels: (detail.labels || []).map(function (l) { return l.name }).join(', '),
        assignee: (detail.assignees || []).map(function (a) { return a.login }).join(', '),
        milestone: detail.milestone ? String(detail.milestone.number) : ''
      })
      setEditing(true)
      setError(null)
    }

    function submitEdit() {
      if (!selected) return
      if (!editDraft.title.trim()) { setError(new Error(t('issues.title') + ' ' + t('error'))); return }
      setBusy(true)
      setError(null)
      var patch = {
        title: editDraft.title.trim(), body: editDraft.body, state: editDraft.state,
        labels: splitList(editDraft.labels),
        assignee: editDraft.assignee.trim(),
        milestone: editDraft.milestone.trim() ? Number(editDraft.milestone.trim()) : null
      }
      api('issue/update', { method: 'POST', body: { platform: platform, project: path, number: selected, patch: patch } }).then(function (value) {
        setDetail(value)
        setEditing(false)
        setBusy(false)
        load()
      }).catch(function (err) { setError(err); setBusy(false) })
    }

    function submitComment() {
      if (!comment.trim() || selected === null) return
      setBusy(true)
      setError(null)
      api('issue/comment', { method: 'POST', body: { platform: platform, project: path, number: selected, body: comment } }).then(function () {
        setComment('')
        setBusy(false)
        setReloadToken(function (n) { return n + 1 })
        if (selected !== null) openIssue({ number: selected })
      }).catch(function (err) { setError(err); setBusy(false) })
    }

    if (selected !== null) {
      var issue = detail || list && list.items.find(function (i) { return i.number === selected }) || null
      return h('div', { className: 'dtr-detail dtr-issue-detail' },
        h('div', { className: 'dtr-detail-head' },
          h('button', { type: 'button', className: 'dtr-btn', onClick: function () { setSelected(null); setDetail(null); setEditing(false); setError(null) } }, h(Glyph, { name: 'back' }), t('issues.detail')),
          issue ? h(PlatformBadge, { platform: platform }) : null,
          issue ? h(StateMark, { state: issue.state }, t('issues.state.' + issue.state) || issue.state) : null),
        h(ErrorBanner, { error: error }),
        issue ? h('div', { className: 'dtr-detail-title' }, '#' + issue.number + ' ' + issue.title) : h(Empty, { loading: true }, t('loading')),
        issue ? h('div', { className: 'dtr-kv' },
          issue.author ? h('span', null, issue.author.login) : null,
          issue.createdAt ? h('span', null, shortTime(issue.createdAt)) : null,
          issue.milestone ? h('span', null, t('issues.milestone.label') + ' ' + issue.milestone.title) : null,
          typeof issue.commentCount === 'number' ? h('span', null, t('comments') + ': ' + issue.commentCount) : null,
          (issue.labels || []).map(function (l, i) { return h('span', { key: i, className: 'dtr-chip' }, l.name) }),
          issue.webUrl ? h('a', { href: issue.webUrl, target: '_blank', rel: 'noreferrer', 'aria-label': 'GitHub / Gitee ↗' }, h(Glyph, { name: 'external', size: 14 })) : null) : null,
        issue && issue.body ? h('div', { className: 'dtr-prose' }, issue.body) : null,
        props.writeEnabled && issue && !editing ? h('div', { className: 'dtr-row-actions' },
          h('button', { type: 'button', className: 'dtr-btn', onClick: startEdit, disabled: busy }, t('edit'))) : null,
        editing ? h('div', { className: 'dtr-form' },
          h('h3', { style: { margin: '0 0 8px', fontSize: '13px' } }, t('issues.edit')),
          h('div', { className: 'dtr-field' }, h('label', null, t('issues.title') + ' *'), h('input', { className: 'dtr-input', value: editDraft.title, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { title: fieldValue(e) }) }) } })),
          h('div', { className: 'dtr-field' }, h('label', null, t('issues.body')), h('textarea', { className: 'dtr-textarea', value: editDraft.body, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { body: fieldValue(e) }) }) } })),
          h('div', { className: 'dtr-field' }, h('label', null, t('issues.state.open') + ' / ' + t('issues.state.closed')), h('select', { className: 'dtr-select', value: editDraft.state, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { state: fieldValue(e) }) }) } },
            h('option', { value: 'open' }, t('issues.state.open')), issue && issue.rawState === 'progressing' ? h('option', { value: 'progressing' }, t('issues.state.progressing')) : null, h('option', { value: 'closed' }, t('issues.state.closed')))),
          h('div', { className: 'dtr-field' }, h('label', null, t('issues.labels')), h('input', { className: 'dtr-input', value: editDraft.labels, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { labels: fieldValue(e) }) }) } })),
          h('div', { className: 'dtr-field' }, h('label', null, t('issues.assignee')), h('input', { className: 'dtr-input', value: editDraft.assignee, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { assignee: fieldValue(e) }) }) } })),
          h('div', { className: 'dtr-field' }, h('label', null, t('issues.milestone')), h('input', { className: 'dtr-input', value: editDraft.milestone, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { milestone: fieldValue(e) }) }) } })),
          h('div', { className: 'dtr-row-actions' },
            h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy, onClick: submitEdit }, t('save')),
            h('button', { type: 'button', className: 'dtr-btn', onClick: function () { setEditing(false) } }, t('cancel')))) : null,
        h(Comments, { platform: platform, project: path, kind: 'issue', number: selected, caps: caps, count: issue ? issue.commentCount : null, reloadToken: reloadToken }),
        props.writeEnabled ? h('div', { className: 'dtr-comment-box' },
          h('div', { className: 'dtr-field' }, h('label', null, t('issues.comment')), h('textarea', { className: 'dtr-textarea', placeholder: t('issues.comment.placeholder'), value: comment, onChange: function (e) { setComment(fieldValue(e)) } })),
          h('div', { className: 'dtr-row-actions' }, h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy || !comment.trim(), onClick: submitComment }, t('issues.comment.send')))) : h('div', { className: 'dtr-note' }, t('write.disabled')))
    }

    return h('div', null,
      h('div', { className: 'dtr-toolbar' },
        h(Segmented, { options: [{ value: 'open', label: t('issues.open'), active: state === 'open' }, { value: 'all', label: t('issues.all'), active: state === 'all' }], onChange: function (v) { setState(v); setPage(1) } }),
        h('input', { className: 'dtr-input', style: { maxWidth: '240px' }, placeholder: t('issues.search'), value: search, onChange: function (e) { setSearch(fieldValue(e)) }, onKeyDown: function (e) { if (e.key === 'Enter') { setQuery(search.trim()); setPage(1) } } }),
        h('button', { type: 'button', className: 'dtr-btn', disabled: busy, onClick: function () { setQuery(search.trim()); setPage(1) } }, h(Glyph, { name: 'search' }), t('search')),
        h('span', { className: 'grow' }),
        h('button', { type: 'button', className: 'dtr-btn', onClick: load, disabled: busy }, h(Glyph, { name: 'refresh' }), t('refresh')),
        props.writeEnabled ? h('button', { type: 'button', className: 'dtr-btn primary', onClick: function () { setShowForm(!showForm) } }, h(Glyph, { name: 'plus' }), t('issues.new')) : null),
      h(ErrorBanner, { error: error }),
      showForm && props.writeEnabled ? h('div', { className: 'dtr-form' },
        h('div', { className: 'dtr-field' }, h('label', null, t('issues.title') + ' *'), h('input', { className: 'dtr-input', value: draft.title, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { title: fieldValue(e) }) }) } })),
        h('div', { className: 'dtr-field' }, h('label', null, t('issues.body')), h('textarea', { className: 'dtr-textarea', value: draft.body, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { body: fieldValue(e) }) }) } })),
        h('div', { className: 'dtr-field' }, h('label', null, t('issues.labels')), h('input', { className: 'dtr-input', value: draft.labels, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { labels: fieldValue(e) }) }) } })),
        h('div', { className: 'dtr-field' }, h('label', null, t('issues.assignee')), h('input', { className: 'dtr-input', value: draft.assignee, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { assignee: fieldValue(e) }) }) } })),
        h('div', { className: 'dtr-field' }, h('label', null, t('issues.milestone')), h('input', { className: 'dtr-input', value: draft.milestone, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { milestone: fieldValue(e) }) }) } })),
        h('div', { className: 'dtr-row-actions' },
          h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy, onClick: submitCreate }, t('issues.create')),
          h('button', { type: 'button', className: 'dtr-btn', onClick: function () { setShowForm(false) } }, t('issues.cancel')))) : null,
      list && list.items.length === 0 ? h(Empty, { icon: 'issue' }, t('issues.empty')) : null,
      list ? h('div', { className: 'dtr-list' }, list.items.map(function (item) {
        return h('button', { key: item.id, type: 'button', className: 'dtr-row', onClick: function () { openIssue(item) } },
          h('span', { className: 'num' }, '#' + item.number),
          h('span', { style: { flex: '1 1 auto', minWidth: 0 } },
            h('div', { className: 'title' }, item.title),
            h('div', { className: 'meta' },
              h(StateMark, { state: item.state }, stateLabel(item.state)),
              item.author ? h('span', { className: 'dtr-author' }, item.author.login) : null,
              item.milestone ? h('span', { className: 'dtr-milestone' }, h(Glyph, { name: 'milestone', size: 12 }), item.milestone.title) : null,
              typeof item.commentCount === 'number' ? h('span', { className: 'dtr-count' }, h(Glyph, { name: 'comment', size: 12 }), item.commentCount) : null,
              item.labels.length ? h('span', { className: 'dtr-tags' }, item.labels.map(function (l, i) { return h('span', { key: i, className: 'dtr-tag' }, l.name) })) : null,
              h('span', { className: 'dtr-time' }, shortTime(item.updatedAt)))))
      })) : null,
      list ? h(Pager, { page: { number: page, nextPage: list.page && list.page.nextPage, total: list.page && list.page.total }, onPage: setPage, busy: busy }) : null)
  }

  /** Milestones tab: list with progress, create/edit form, delete. */
  function MilestonesView(props) {
    var project = props.project
    var platform = project.platform
    var path = project.path
    var stateHook = React.useState('open')
    var state = stateHook[0]
    var setState = stateHook[1]
    var listHook = React.useState(null)
    var list = listHook[0]
    var setList = listHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var busyHook = React.useState(false)
    var busy = busyHook[0]
    var setBusy = busyHook[1]
    var showFormHook = React.useState(false)
    var showForm = showFormHook[0]
    var setShowForm = showFormHook[1]
    var draftHook = React.useState({ title: '', due: '', description: '' })
    var draft = draftHook[0]
    var setDraft = draftHook[1]
    var editingHook = React.useState(null)
    var editingId = editingHook[0]
    var setEditingId = editingHook[1]
    var editHook = React.useState({ title: '', due: '', description: '', state: 'open' })
    var editDraft = editHook[0]
    var setEditDraft = editHook[1]

    var load = React.useCallback(function () {
      setBusy(true)
      setError(null)
      api(withParams('milestones', { platform: platform, project: path, state: state })).then(function (result) { setList(result.items); setBusy(false) }).catch(function (err) { setError(err); setBusy(false) })
    }, [platform, path, state])
    React.useEffect(function () { load() }, [load])
    React.useEffect(function () { setEditingId(null); setShowForm(false) }, [platform, path])

    function create() {
      if (!draft.title.trim()) { setError(new Error(t('milestones.title') + ' ' + t('error'))); return }
      if (platform === 'gitee' && !draft.due.trim()) { setError(new Error(t('milestones.required.due'))); return }
      setBusy(true)
      setError(null)
      api('milestone/create', { method: 'POST', body: { platform: platform, project: path, title: draft.title.trim(), dueOn: draft.due.trim() || undefined, description: draft.description } })
        .then(function () { setDraft({ title: '', due: '', description: '' }); setShowForm(false); setBusy(false); load() })
        .catch(function (err) { setError(err); setBusy(false) })
    }

    function startEdit(ms) {
      setEditingId(ms.number)
      setShowForm(false)
      setEditDraft({ title: ms.title || '', due: ms.dueOn ? String(ms.dueOn).slice(0, 10) : '', description: ms.description || '', state: ms.state || 'open' })
      setError(null)
    }

    function saveEdit() {
      if (editingId === null) return
      if (!editDraft.title.trim()) { setError(new Error(t('milestones.title') + ' ' + t('error'))); return }
      if (platform === 'gitee' && !editDraft.due.trim()) { setError(new Error(t('milestones.required.due'))); return }
      setBusy(true)
      setError(null)
      api('milestone/update', { method: 'POST', body: { platform: platform, project: path, number: editingId, patch: { title: editDraft.title.trim(), dueOn: editDraft.due.trim() || (platform === 'github' ? null : undefined), description: editDraft.description, state: editDraft.state } } })
        .then(function () { setEditingId(null); setBusy(false); load() })
        .catch(function (err) { setError(err); setBusy(false) })
    }

    function remove(ms) {
      if (typeof window !== 'undefined' && window.confirm && !window.confirm(t('milestones.confirm') + ' ' + ms.title)) return
      setBusy(true)
      setError(null)
      api('milestone/delete', { method: 'POST', body: { platform: platform, project: path, number: ms.number } }).then(function () { setBusy(false); load() }).catch(function (err) { setError(err); setBusy(false) })
    }

    return h('div', null,
      h('div', { className: 'dtr-toolbar' },
        h(Segmented, { options: [{ value: 'open', label: t('milestones.open'), active: state === 'open' }, { value: 'all', label: t('milestones.all'), active: state === 'all' }], onChange: setState }),
        h('span', { className: 'grow' }),
        h('button', { type: 'button', className: 'dtr-btn', onClick: load, disabled: busy }, h(Glyph, { name: 'refresh' }), t('refresh')),
        props.writeEnabled ? h('button', { type: 'button', className: 'dtr-btn primary', onClick: function () { setShowForm(!showForm) } }, h(Glyph, { name: 'plus' }), t('milestones.new')) : null),
      h(ErrorBanner, { error: error }),
      showForm && props.writeEnabled ? h('div', { className: 'dtr-form' },
        h('div', { className: 'dtr-field' }, h('label', null, t('milestones.title') + ' *'), h('input', { className: 'dtr-input', value: draft.title, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { title: fieldValue(e) }) }) } })),
        h('div', { className: 'dtr-field' }, h('label', null, t('milestones.due') + (platform === 'gitee' ? ' *' : '')), h('input', { className: 'dtr-input', type: 'date', value: draft.due, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { due: fieldValue(e) }) }) } })),
        h('div', { className: 'dtr-field' }, h('label', null, t('milestones.description')), h('textarea', { className: 'dtr-textarea', value: draft.description, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { description: fieldValue(e) }) }) } })),
        h('div', { className: 'dtr-row-actions' },
          h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy, onClick: create }, t('milestones.create')),
          h('button', { type: 'button', className: 'dtr-btn', onClick: function () { setShowForm(false) } }, t('cancel')))) : null,
      editingId !== null && props.writeEnabled ? h('div', { className: 'dtr-form' },
        h('h3', { style: { margin: '0 0 8px', fontSize: '13px' } }, t('milestones.edit')),
        h('div', { className: 'dtr-field' }, h('label', null, t('milestones.title') + ' *'), h('input', { className: 'dtr-input', value: editDraft.title, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { title: fieldValue(e) }) }) } })),
        h('div', { className: 'dtr-field' }, h('label', null, t('milestones.due') + (platform === 'gitee' ? ' *' : '')), h('input', { className: 'dtr-input', type: 'date', value: editDraft.due, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { due: fieldValue(e) }) }) } })),
        h('div', { className: 'dtr-field' }, h('label', null, t('milestones.description')), h('textarea', { className: 'dtr-textarea', value: editDraft.description, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { description: fieldValue(e) }) }) } })),
        h('div', { className: 'dtr-field' }, h('label', null, t('milestones.state')), h('select', { className: 'dtr-select', value: editDraft.state, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { state: fieldValue(e) }) }) } },
          h('option', { value: 'open' }, t('milestones.open')), h('option', { value: 'closed' }, t('issues.closed')))),
        h('div', { className: 'dtr-row-actions' },
          h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy, onClick: saveEdit }, t('save')),
          h('button', { type: 'button', className: 'dtr-btn', onClick: function () { setEditingId(null) } }, t('cancel')))) : null,
      list && list.length === 0 ? h(Empty, { icon: 'milestone' }, t('milestones.empty')) : null,
      list ? h('div', { className: 'dtr-list dtr-ms-list' }, list.map(function (ms) {
        var total = (ms.openIssues || 0) + (ms.closedIssues || 0)
        var pct = total > 0 ? Math.round((ms.closedIssues / total) * 100) : 0
        return h('div', { key: ms.id, className: 'dtr-card dtr-ms-card' },
          h('div', { className: 'dtr-ms-body' },
            h('div', { className: 'dtr-ms-head' },
              h('div', { className: 'dtr-ms-icon', 'aria-hidden': 'true' }, h(Glyph, { name: 'milestone', size: 16 })),
              h('div', { className: 'dtr-ms-title' }, ms.title),
              h(StateMark, { state: ms.state }, t('issues.state.' + ms.state) || ms.state)),
            ms.description ? h('div', { className: 'dtr-ms-desc' }, ms.description) : null,
            h('div', { className: 'dtr-kv dtr-ms-meta' },
              ms.dueOn ? h('span', { className: 'dtr-due' }, h(Glyph, { name: 'milestone', size: 12 }), t('milestones.due.short') + ' ' + shortTime(ms.dueOn)) : null,
              h('span', { className: 'dtr-progress-label' }, t('milestones.progress') + ' ' + (ms.closedIssues || 0) + '/' + total + ' · ' + pct + '%')),
            h('div', { className: 'dtr-bar', role: 'progressbar', 'aria-valuenow': pct }, h('span', { style: { width: pct + '%' } }))),
          props.writeEnabled ? h('div', { className: 'dtr-row-actions', style: { margin: 0 } },
            h('button', { type: 'button', className: 'dtr-btn', disabled: busy, onClick: function () { startEdit(ms) } }, t('edit')),
            h('button', { type: 'button', className: 'dtr-btn danger', disabled: busy, onClick: function () { remove(ms) } }, t('milestones.delete'))) : null)
      })) : null)
  }

  /** Pull requests tab: list, create, detail with diff/comments, review, merge, close/reopen. */
  function PullsView(props) {
    var project = props.project
    var platform = project.platform
    var path = project.path
    var caps = props.caps
    var stateHook = React.useState('open')
    var state = stateHook[0]
    var setState = stateHook[1]
    var pageHook = React.useState(1)
    var page = pageHook[0]
    var setPage = pageHook[1]
    var listHook = React.useState(null)
    var list = listHook[0]
    var setList = listHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var busyHook = React.useState(false)
    var busy = busyHook[0]
    var setBusy = busyHook[1]
    var selectedHook = React.useState(null)
    var selected = selectedHook[0]
    var setSelected = selectedHook[1]
    var detailHook = React.useState(null)
    var detail = detailHook[0]
    var setDetail = detailHook[1]
    var diffHook = React.useState(null)
    var diff = diffHook[0]
    var setDiff = diffHook[1]
    var commentHook = React.useState('')
    var comment = commentHook[0]
    var setComment = commentHook[1]
    var methodHook = React.useState('merge')
    var method = methodHook[0]
    var setMethod = methodHook[1]
    var deleteHook = React.useState(false)
    var deleteBranch = deleteHook[0]
    var setDeleteBranch = deleteHook[1]
    var reviewHook = React.useState('')
    var reviewBody = reviewHook[0]
    var setReviewBody = reviewHook[1]
    var noticeHook = React.useState(null)
    var notice = noticeHook[0]
    var setNotice = noticeHook[1]
    var reloadHook = React.useState(0)
    var reloadToken = reloadHook[0]
    var setReloadToken = reloadHook[1]
    var showFormHook = React.useState(false)
    var showForm = showFormHook[0]
    var setShowForm = showFormHook[1]
    var createHook = React.useState({ title: '', head: '', base: '', body: '', draft: false })
    var createDraft = createHook[0]
    var setCreateDraft = createHook[1]
    var checksHook = React.useState(null)
    var checks = checksHook[0]
    var setChecks = checksHook[1]
    var reviewCommentsHook = React.useState(null)
    var reviewComments = reviewCommentsHook[0]
    var setReviewComments = reviewCommentsHook[1]
    var reviewsHook = React.useState(null)
    var reviews = reviewsHook[0]
    var setReviews = reviewsHook[1]
    var readinessHook = React.useState(null)
    var readiness = readinessHook[0]
    var setReadiness = readinessHook[1]
    var inlinePathHook = React.useState('')
    var inlinePath = inlinePathHook[0]
    var setInlinePath = inlinePathHook[1]
    var inlineLineHook = React.useState('')
    var inlineLine = inlineLineHook[0]
    var setInlineLine = inlineLineHook[1]
    var inlineBodyHook = React.useState('')
    var inlineBody = inlineBodyHook[0]
    var setInlineBody = inlineBodyHook[1]

    var loadSeq = React.useRef(0)
    var load = React.useCallback(function () {
      var seq = ++loadSeq.current
      setBusy(true)
      setError(null)
      api(withParams('pulls', { platform: platform, project: path, state: state, page: page, limit: 25 })).then(function (result) {
        if (seq !== loadSeq.current) return
        setList(result)
        setBusy(false)
      }).catch(function (err) { if (seq !== loadSeq.current) return; setError(err); setBusy(false) })
    }, [platform, path, state, page])
    React.useEffect(function () { load() }, [load])
    React.useEffect(function () { setSelected(null); setDetail(null); setDiff(null); setShowForm(false); setPage(1); setNotice(null); setChecks(null); setReviewComments(null); setReviews(null) }, [platform, path])

    var openSeq = React.useRef(0)
    function openPull(pull) {
      var seq = ++openSeq.current
      setSelected(pull.number)
      setDetail(null)
      setDiff(null)
      setNotice(null)
      setError(null)
      setReloadToken(function (n) { return n + 1 })
      api(withParams('pull', { platform: platform, project: path, number: pull.number })).then(function (full) {
        if (seq === openSeq.current) setDetail(full)
      }).catch(function (err) { if (seq === openSeq.current) setError(err) })
      api(withParams('pull/diff', { platform: platform, project: path, number: pull.number })).then(function (d) {
        if (seq === openSeq.current) setDiff(d)
      }).catch(function (err) { if (seq === openSeq.current) setDiff({ patch: '', error: err.message }) })
      setChecks(null)
      setReviewComments(null)
      setReviews(null)
      setReadiness(null)
      if (hasCap(caps, 'pulls', 'readiness')) {
        api(withParams('pull/readiness', { platform: platform, project: path, number: pull.number })).then(function (r) {
          if (seq === openSeq.current) setReadiness(r)
        }).catch(function (err) { if (seq === openSeq.current) setReadiness({ error: err.message }) })
      }
      if (hasCap(caps, 'pulls', 'checks')) {
        api(withParams('pull/checks', { platform: platform, project: path, number: pull.number })).then(function (c) {
          if (seq === openSeq.current) setChecks(c)
        }).catch(function (err) { if (seq === openSeq.current) setChecks({ state: 'none', checks: [], error: err.message }) })
      }
      if (hasCap(caps, 'pulls', 'reviewComments')) {
        api(withParams('pull/review-comments', { platform: platform, project: path, number: pull.number, limit: 100 })).then(function (c) {
          if (seq === openSeq.current) setReviewComments(c)
        }).catch(function (err) { if (seq === openSeq.current) setReviewComments({ items: [], error: err.message }) })
      }
      if (hasCap(caps, 'pulls', 'reviews')) {
        api(withParams('pull/reviews', { platform: platform, project: path, number: pull.number })).then(function (c) {
          if (seq === openSeq.current) setReviews(c)
        }).catch(function (err) { if (seq === openSeq.current) setReviews({ items: [], error: err.message }) })
      }
    }

    function runAction(pathName, payload, confirmText) {
      if (confirmText && typeof window !== 'undefined' && window.confirm && !window.confirm(confirmText)) return
      setBusy(true)
      setError(null)
      api(pathName, { method: 'POST', body: Object.assign({ platform: platform, project: path, number: selected }, payload) })
        .then(function (result) {
          setBusy(false)
          openPull({ number: selected })
          load()
          if (pathName === 'pull/merge') {
            if (result && result.warning) setNotice(result.warning)
            else if (result && result.merged === false) setNotice(result.message || t('error'))
          }
        })
        .catch(function (err) { setError(err); setBusy(false) })
    }

    function submitInline() {
      if (selected === null || !inlineBody.trim() || !inlinePath.trim()) return
      var lineNum = Number(inlineLine)
      if (!Number.isFinite(lineNum) || lineNum < 1) { setError(new Error(t('pulls.reviewComments.locator'))); return }
      setBusy(true)
      setError(null)
      var payload = { platform: platform, project: path, number: selected, body: inlineBody, path: inlinePath.trim() }
      if (platform === 'gitee') payload.position = lineNum
      else payload.line = lineNum
      api('pull/review-comment', { method: 'POST', body: payload })
        .then(function () {
          setBusy(false)
          setInlineBody('')
          openPull({ number: selected })
          setNotice(t('pulls.reviewComments.saved'))
        })
        .catch(function (err) { setError(err); setBusy(false) })
    }
    function submitCreate() {
      if (!createDraft.title.trim() || !createDraft.head.trim() || !createDraft.base.trim()) { setError(new Error(t('pulls.title') + ' / ' + t('pulls.head') + ' / ' + t('pulls.base') + ' ' + t('error'))); return }
      setBusy(true)
      setError(null)
      api('pull/create', { method: 'POST', body: { platform: platform, project: path, title: createDraft.title.trim(), head: createDraft.head.trim(), base: createDraft.base.trim(), body: createDraft.body, draft: createDraft.draft === true } })
        .then(function (created) {
          setBusy(false)
          setShowForm(false)
          setCreateDraft({ title: '', head: '', base: project.defaultBranch || '', body: '', draft: false })
          load()
          if (created && created.number) openPull(created)
        })
        .catch(function (err) { setError(err); setBusy(false) })
    }

    function submitComment() {
      if (!comment.trim() || selected === null) return
      setBusy(true)
      setError(null)
      api('pull/comment', { method: 'POST', body: { platform: platform, project: path, number: selected, body: comment } }).then(function () {
        setComment('')
        setBusy(false)
        setReloadToken(function (n) { return n + 1 })
        if (selected !== null) openPull({ number: selected })
      }).catch(function (err) { setError(err); setBusy(false) })
    }

    if (selected !== null) {
      var pull = detail || list && list.items.find(function (p) { return p.number === selected }) || null
      var isOpen = !!pull && pull.state === 'open'
      var headMissing = !!pull && !(pull.head && pull.head.sha)
      var canReview = props.writeEnabled && isOpen && hasCap(caps, 'pulls', 'review')
      var canMerge = props.writeEnabled && isOpen && hasCap(caps, 'pulls', 'merge')
      var canClose = props.writeEnabled && isOpen && hasCap(caps, 'pulls', 'close')
      var canReopen = props.writeEnabled && !!pull && pull.state === 'closed' && hasCap(caps, 'pulls', 'reopen')
      var canReady = props.writeEnabled && isOpen && !!pull && pull.isDraft === true && hasCap(caps, 'pulls', 'ready')
      var canComment = props.writeEnabled && hasCap(caps, 'pulls', 'comment')
      var verdicts = platform === 'gitee' ? [['force', t('pulls.review.force')]] : [['approve', t('pulls.review.approve')], ['request_changes', t('pulls.review.request_changes')], ['comment', t('pulls.review.comment')]]
      return h('div', { className: 'dtr-detail dtr-pull-detail' },
        h('div', { className: 'dtr-detail-head' },
          h('button', { type: 'button', className: 'dtr-btn', onClick: function () { setSelected(null); setDetail(null); setDiff(null); setError(null); setNotice(null) } }, h(Glyph, { name: 'back' }), t('pulls.detail')),
          h(PlatformBadge, { platform: platform }),
          pull ? h(StateMark, { state: pull.state }, t('pulls.' + (pull.state === 'open' ? 'open' : pull.state === 'closed' ? 'closed' : 'merged')) || pull.state) : null,
          pull && pull.isDraft ? h(Badge, null, t('pulls.draft')) : null),
        h(ErrorBanner, { error: error }),
        notice ? h('div', { className: 'dtr-note' }, notice) : null,
        pull ? h('div', { className: 'dtr-detail-title' }, '#' + pull.number + ' ' + pull.title) : h(Empty, { loading: true }, t('loading')),
        pull ? h('div', { className: 'dtr-kv' },
          pull.author ? h('span', null, pull.author.login) : null,
          h('span', { className: 'dtr-branch' }, h(Glyph, { name: 'branch', size: 13 }), pull.head.ref + ' → ' + pull.base.ref),
          pull.createdAt ? h('span', null, shortTime(pull.createdAt)) : null,
          pull.webUrl ? h('a', { href: pull.webUrl, target: '_blank', rel: 'noreferrer', 'aria-label': 'GitHub / Gitee ↗' }, h(Glyph, { name: 'external', size: 14 })) : null) : null,
        pull && pull.body ? h('div', { className: 'dtr-prose' }, pull.body) : null,
        props.writeEnabled && pull && (canClose || canReopen || canReady) ? h('div', { className: 'dtr-row-actions' },
          canReady ? h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy, onClick: function () { runAction('pull/ready', {}, t('pulls.ready') + ' #' + pull.number + '?') } }, t('pulls.ready')) : null,
          canClose ? h('button', { type: 'button', className: 'dtr-btn', disabled: busy, onClick: function () { runAction('pull/close', { reopen: false }, t('pulls.close') + ' #' + pull.number + '?') } }, t('pulls.close')) : null,
          canReopen ? h('button', { type: 'button', className: 'dtr-btn', disabled: busy, onClick: function () { runAction('pull/close', { reopen: true }, t('pulls.reopen') + ' #' + pull.number + '?') } }, t('pulls.reopen')) : null) : null,
        !props.writeEnabled && pull ? h('div', { className: 'dtr-note' }, t('write.disabled')) : null,
        hasCap(caps, 'pulls', 'readiness') ? h('div', { className: 'dtr-readiness' },
          h('h3', null, h(Glyph, { name: 'check', size: 14 }), ' ', t('pulls.readiness'),
            h('button', { type: 'button', className: 'dtr-btn', style: { marginLeft: 'auto' }, onClick: function () { if (selected !== null) openPull({ number: selected }) } }, h(Glyph, { name: 'refresh', size: 12 }), t('pulls.readiness.refresh'))),
          !readiness ? h(Empty, { loading: true }, t('loading')) : readiness.error ? h('div', { className: 'dtr-note' }, t('pulls.readiness.unavailable') + ': ' + String(readiness.error)) : h('div', null,
            h('div', { className: 'dtr-kv' },
              h('span', { className: 'dtr-badge ' + (readiness.ready ? (readiness.uncertain || (readiness.warnings && readiness.warnings.length) ? 'muted' : 'ok') : 'bad') }, readiness.ready ? (readiness.uncertain || (readiness.warnings && readiness.warnings.length) ? t('pulls.readiness.readyWithUnknown') : t('pulls.readiness.ready')) : t('pulls.readiness.notReady')),
              h('span', null, t('pulls.readiness.mergeable') + ': ' + (readiness.mergeable === true ? (isEnglish() ? 'yes' : '可以') : readiness.mergeable === false ? t('pulls.readiness.mergeable.false') : t('pulls.readiness.mergeable.null'))),
              readiness.mergeableState ? h('span', null, 'mergeableState: ' + readiness.mergeableState) : null,
              readiness.reviewDecision ? h('span', null, 'reviewDecision: ' + readiness.reviewDecision) : null,
              readiness.reviews ? h('span', null, 'approve ' + readiness.reviews.approved + ' / changes_requested ' + readiness.reviews.changesRequested) : null,
              readiness.unresolvedReviewComments ? h('span', null, t('pulls.reviewComments.unresolved') + ': ' + readiness.unresolvedReviewComments) : null),
            readiness.blockers && readiness.blockers.length ? h('div', null,
              h('div', { className: 'dtr-note' }, t('pulls.readiness.blockers')),
              h('ul', { className: 'dtr-readiness-list' }, readiness.blockers.map(function (b, i) { return h('li', { key: 'b-' + i }, t('pulls.readiness.blocker.' + b) === 'pulls.readiness.blocker.' + b ? b : t('pulls.readiness.blocker.' + b)) }))) : null,
            readiness.warnings && readiness.warnings.length ? h('div', null,
              h('div', { className: 'dtr-note' }, t('pulls.readiness.warnings')),
              h('ul', { className: 'dtr-readiness-list' }, readiness.warnings.map(function (w, i) { return h('li', { key: 'w-' + i }, t('pulls.readiness.warning.' + w) === 'pulls.readiness.warning.' + w ? w : t('pulls.readiness.warning.' + w)) }))) : null,
            readiness.checks ? h('div', { className: 'dtr-note' }, 'CI: ' + readiness.checks.state + ' · ' + (readiness.checks.satisfied ? t('pulls.checks.satisfied') : t('pulls.checks.notSatisfied')) + (readiness.checks.stale ? ' · ' + t('pulls.checks.stale') : '') + (readiness.checks.requiredKnown === false ? ' · ' + t('pulls.readiness.warning.required-checks-unknown') : '')) : null,
            h('div', { className: 'dtr-note' }, t('pulls.readiness.note')))) : null,
        hasCap(caps, 'pulls', 'checks') ? h('div', { className: 'dtr-checks' },
          h('h3', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, h(Glyph, { name: 'review', size: 14 }), ' ', t('pulls.checks'),
            checks && checks.state ? h('span', { className: 'dtr-badge ' + (checks.state === 'success' ? 'ok' : checks.state === 'failure' ? 'bad' : 'muted') }, t('pulls.checks.state.' + checks.state) || checks.state) : null,
            h('button', { type: 'button', className: 'dtr-btn', style: { marginLeft: 'auto' }, onClick: function () { if (selected !== null) openPull({ number: selected }) } }, h(Glyph, { name: 'refresh', size: 12 }), t('pulls.checks.refresh'))),
          checks && checks.error ? h('div', { className: 'dtr-note' }, String(checks.error)) : null,
          !checks ? h(Empty, { loading: true }, t('loading')) : checks.checks.length === 0 ? h(Empty, { icon: 'review' }, t('pulls.checks.none')) :
          h('ul', { className: 'dtr-check-list' }, checks.checks.map(function (c, i) {
            var tone = c.status !== 'completed' || c.conclusion === 'pending' ? 'pending' : c.conclusion === 'success' || c.conclusion === 'neutral' || c.conclusion === 'skipped' ? 'success' : 'failure'
            return h('li', { key: (c.id || c.name || 'check') + '-' + i, className: 'dtr-check' },
              h('span', { className: 'dtr-check-dot ' + tone }),
              h('span', { className: 'dtr-check-name' }, c.name || t('pulls.checks')),
              h('span', { className: 'dtr-check-state ' + tone }, c.conclusion || c.status || ''),
              c.url ? h('a', { href: c.url, target: '_blank', rel: 'noreferrer' }, t('pulls.checks.open') + ' ↗') : null)
          })),
          checks && checks.stale ? h('div', { className: 'dtr-note' }, t('pulls.checks.stale')) : null,
          checks && checks.requiredKnown === false ? h('div', { className: 'dtr-note' }, t('pulls.checks.requiredKnown') + ': ' + t('pulls.readiness.warning.required-checks-unknown')) : null,
          checks && checks.requiredKnown === true ? h('div', { className: 'dtr-note' }, t('pulls.checks.requiredKnown') + ': ' + (checks.required && checks.required.length ? checks.required.join(', ') : '(none)') + (checks.missing && checks.missing.length ? ' · ' + t('pulls.checks.missing') + ': ' + checks.missing.join(', ') : '')) : null,
          checks && checks.satisfied === false && checks.state === 'success' && checks.requiredKnown !== false ? h('div', { className: 'dtr-note' }, t('pulls.checks.notSatisfied')) : null,
          checks && checks.satisfied === true ? h('div', { className: 'dtr-note' }, t('pulls.checks.satisfied')) : null,
          checks && checks.sha ? h('div', { className: 'dtr-note', style: { marginTop: '6px' } }, t('pulls.checks.sha') + ' ' + String(checks.sha).slice(0, 12)) : null) : null,
        hasCap(caps, 'pulls', 'reviews') ? h('div', { className: 'dtr-reviews' },
          h('h3', null, h(Glyph, { name: 'review', size: 14 }), ' ', t('pulls.reviews')),
          !reviews ? null : reviews.error ? h('div', { className: 'dtr-note' }, String(reviews.error)) : reviews.items.length === 0 ? h('p', { className: 'dtr-lzero' }, t('pulls.reviews.none')) :
          h('ul', { className: 'dtr-review-list' }, reviews.items.map(function (r) {
            return h('li', { key: r.id, className: 'dtr-review' },
              h('span', { className: 'dtr-badge ' + (r.state === 'APPROVED' || r.state === 'approved' ? 'ok' : r.state === 'CHANGES_REQUESTED' || r.state === 'changes_requested' ? 'bad' : 'muted') }, r.state || '?'),
              r.author ? h('span', { className: 'dtr-review-author' }, r.author.login) : null,
              r.body ? h('span', { className: 'dtr-review-body' }, String(r.body).slice(0, 300)) : null,
              r.submittedAt ? h('span', { className: 'dtr-commit-meta' }, shortTime(r.submittedAt)) : null)
          }))) : null,
        h('h3', null, h(Glyph, { name: 'push', size: 14 }), ' ', t('pulls.diff')),
        h('h3', null, h(Glyph, { name: 'push', size: 14 }), ' ', t('pulls.diff')),
        diff && diff.error ? h('div', { className: 'dtr-error', role: 'alert' }, String(diff.error)) : null,
        diff && diff.truncated ? h('div', { className: 'dtr-note' }, t('pulls.diff.truncated')) : null,
        diff ? (diff.patch ? h('pre', { className: 'dtr-pre' }, diff.patch) : diff.error ? null : h(Empty, { icon: 'pull' }, t('pulls.no.diff'))) : h(Empty, { loading: true }, t('loading')),
        hasCap(caps, 'pulls', 'reviewComments') ? h('div', { className: 'dtr-inline-reviews' },
          h('h3', null, h(Glyph, { name: 'comment', size: 14 }), ' ', t('pulls.reviewComments')),
          reviewComments && reviewComments.error ? h('div', { className: 'dtr-note' }, String(reviewComments.error)) : null,
          !reviewComments ? h(Empty, { loading: true }, t('loading')) : reviewComments.items.length === 0 ? h(Empty, { icon: 'comment' }, t('pulls.reviewComments.none')) :
          h('ul', { className: 'dtr-review-comments' }, reviewComments.items.map(function (rc) {
            return h('li', { key: rc.id, className: 'dtr-review-comment' },
              h('div', { className: 'dtr-kv' },
                rc.author ? h('span', { style: { fontWeight: 600 } }, rc.author.login) : null,
                rc.path ? h('span', { className: 'dtr-inline-path' }, rc.path + (rc.line ? ' : ' + rc.line : '')) : null,
                rc.resolved === true ? h('span', { className: 'dtr-badge ok' }, t('pulls.reviewComments.resolved')) : rc.resolved === false ? h('span', { className: 'dtr-badge muted' }, t('pulls.reviewComments.unresolved')) : null,
                rc.createdAt ? h('span', null, shortTime(rc.createdAt)) : null),
              h('div', { className: 'dtr-comment-body' }, String(rc.body || '').slice(0, 2000)))
          })),
          props.writeEnabled && hasCap(caps, 'pulls', 'reviewComment') ? h('div', { className: 'dtr-inline-form' },
            h('div', { className: 'dtr-note' }, platform === 'gitee' ? t('pulls.reviewComments.giteeHint') : t('pulls.reviewComments.githubHint')),
            h('div', { className: 'dtr-row-actions' },
              h('input', { className: 'dtr-input', placeholder: t('pulls.reviewComments.path.placeholder'), value: inlinePath, 'aria-label': t('pulls.reviewComments.path'), onChange: function (e) { setInlinePath(fieldValue(e)) }, style: { flex: '2' } }),
              h('input', { className: 'dtr-input', type: 'number', min: 1, placeholder: t('pulls.reviewComments.line.placeholder'), value: inlineLine, 'aria-label': t('pulls.reviewComments.line'), onChange: function (e) { setInlineLine(fieldValue(e)) }, style: { width: '130px' } })),
            h('div', { className: 'dtr-field', style: { marginTop: '8px' } }, h('textarea', { className: 'dtr-textarea', placeholder: t('pulls.reviewComments.body'), value: inlineBody, onChange: function (e) { setInlineBody(fieldValue(e)) } })),
            h('div', { className: 'dtr-row-actions' }, h('button', { type: 'button', className: 'dtr-btn', disabled: busy || !inlineBody.trim() || !inlinePath.trim() || !inlineLine, onClick: submitInline }, t('pulls.reviewComments.add')))) : null) : null,
        h(Comments, { platform: platform, project: path, kind: 'pull', number: selected, caps: caps, count: null, reloadToken: reloadToken }),
        canComment ? h('div', { className: 'dtr-comment-box' },
          h('div', { className: 'dtr-field' }, h('textarea', { className: 'dtr-textarea', placeholder: t('pulls.comment.placeholder'), value: comment, onChange: function (e) { setComment(fieldValue(e)) } })),
          h('div', { className: 'dtr-row-actions' }, h('button', { type: 'button', className: 'dtr-btn', disabled: busy || !comment.trim(), onClick: submitComment }, t('pulls.comment')))) : null,
        canReview ? h('div', { className: 'dtr-action-panel' },
          h('h3', null, h(Glyph, { name: 'review', size: 14 }), ' ', t('pulls.review')),
          platform === 'github' ? h('div', { className: 'dtr-field' }, h('textarea', { className: 'dtr-textarea', placeholder: t('pulls.review.body'), value: reviewBody, onChange: function (e) { setReviewBody(fieldValue(e)) } })) : null,
          h('div', { className: 'dtr-row-actions' },
            verdicts.map(function (v) {
              return h('button', { key: v[0], type: 'button', className: 'dtr-btn', disabled: busy, onClick: function () { runAction('pull/review', { verdict: v[0], body: platform === 'github' ? reviewBody : '', force: v[0] === 'force' }, null) } }, v[1])
            }))) : null,
        canMerge ? h('div', { className: 'dtr-action-panel dtr-merge-panel' },
          h('h3', null, h(Glyph, { name: 'merge', size: 14 }), ' ', t('pulls.merge')),
          h('div', { className: 'dtr-row-actions' },
            h('select', { className: 'dtr-select', style: { width: '150px' }, value: method, onChange: function (e) { setMethod(fieldValue(e)) }, 'aria-label': t('pulls.merge.method') },
              ['merge', 'squash', 'rebase'].map(function (m) { return h('option', { key: m, value: m }, m) })),
            h('label', { style: { display: 'inline-flex', gap: '6px', alignItems: 'center', fontSize: '12px' } },
              h('input', { type: 'checkbox', checked: deleteBranch, onChange: function (e) { setDeleteBranch(!!fieldChecked(e)) } }),
              t('pulls.delete.branch')),
            h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy || headMissing, onClick: function () { runAction('pull/merge', { method: method, expectedHeadSha: pull && pull.head ? pull.head.sha : '', deleteBranch: deleteBranch === true }, t('pulls.merge.confirm')) } }, t('pulls.merge'))),
          headMissing ? h('div', { className: 'dtr-note' }, t('pulls.no.sha')) : null) : null,
        pull && pull.state === 'open' && props.writeEnabled && !canMerge ? h('div', { className: 'dtr-note' }, t('pulls.only.open.merge')) : null,
        pull && pull.state === 'merged' ? h('div', { className: 'dtr-note' }, t('pulls.merged')) : null)
    }

    return h('div', null,
      h('div', { className: 'dtr-toolbar' },
        h(Segmented, { options: [{ value: 'open', label: t('pulls.open'), active: state === 'open' }, { value: 'closed', label: t('pulls.closed'), active: state === 'closed' }, { value: 'all', label: t('pulls.all'), active: state === 'all' }], onChange: function (v) { setState(v); setPage(1) } }),
        h('span', { className: 'grow' }),
        h('button', { type: 'button', className: 'dtr-btn', onClick: load, disabled: busy }, h(Glyph, { name: 'refresh' }), t('refresh')),
        props.writeEnabled && hasCap(caps, 'pulls', 'create') ? h('button', { type: 'button', className: 'dtr-btn primary', onClick: function () { setCreateDraft(function (prev) { return Object.assign({}, prev, { base: createDraft.base || project.defaultBranch || '' }) }); setShowForm(!showForm) } }, h(Glyph, { name: 'plus' }), t('pulls.new')) : null),
      h(ErrorBanner, { error: error }),
      showForm && props.writeEnabled ? h('div', { className: 'dtr-form' },
        h('div', { className: 'dtr-field' }, h('label', null, t('pulls.title') + ' *'), h('input', { className: 'dtr-input', value: createDraft.title, onChange: function (e) { setCreateDraft(function (prev) { return Object.assign({}, prev, { title: fieldValue(e) }) }) } })),
        h('div', { className: 'dtr-field' }, h('label', null, t('pulls.head') + ' *'), h('input', { className: 'dtr-input', value: createDraft.head, onChange: function (e) { setCreateDraft(function (prev) { return Object.assign({}, prev, { head: fieldValue(e) }) }) } })),
        h('div', { className: 'dtr-field' }, h('label', null, t('pulls.base') + ' *'), h('input', { className: 'dtr-input', value: createDraft.base, onChange: function (e) { setCreateDraft(function (prev) { return Object.assign({}, prev, { base: fieldValue(e) }) }) } })),
        h('div', { className: 'dtr-field' }, h('label', null, t('pulls.body')), h('textarea', { className: 'dtr-textarea', value: createDraft.body, onChange: function (e) { setCreateDraft(function (prev) { return Object.assign({}, prev, { body: fieldValue(e) }) }) } })),
        h('label', { style: { display: 'inline-flex', gap: '6px', alignItems: 'center', fontSize: '12px', marginBottom: '10px' } }, h('input', { type: 'checkbox', checked: createDraft.draft === true, onChange: function (e) { setCreateDraft(function (prev) { return Object.assign({}, prev, { draft: !!fieldChecked(e) }) }) } }), t('pulls.draft.option')),
        h('div', { className: 'dtr-row-actions' },
          h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy, onClick: submitCreate }, t('pulls.create')),
          h('button', { type: 'button', className: 'dtr-btn', onClick: function () { setShowForm(false) } }, t('cancel')))) : null,
      list && list.items.length === 0 ? h(Empty, { icon: 'pull' }, t('pulls.empty')) : null,
      list ? h('div', { className: 'dtr-list' }, list.items.map(function (item) {
        return h('button', { key: item.id, type: 'button', className: 'dtr-row', onClick: function () { openPull(item) } },
          h('span', { className: 'num' }, '#' + item.number),
          h('span', { style: { flex: '1 1 auto', minWidth: 0 } },
            h('div', { className: 'title' }, item.title, item.isDraft ? h(Badge, null, t('pulls.draft')) : null),
            h('div', { className: 'meta' },
              h(StateMark, { state: item.state }, stateLabel(item.state)),
              h('span', { className: 'dtr-branch' }, h(Glyph, { name: 'branch', size: 12 }), item.head.ref + ' → ' + item.base.ref),
              item.author ? h('span', { className: 'dtr-author' }, item.author.login) : null,
              h('span', { className: 'dtr-time' }, shortTime(item.updatedAt)))))
      })) : null,
      list ? h(Pager, { page: { number: page, nextPage: list.page && list.page.nextPage, total: list.page && list.page.total }, onPage: setPage, busy: busy }) : null)
  }

  /** The main page: account status + repository list + one detail column. */
  function TrackerPage() {
    var statusHook = React.useState(null)
    var status = statusHook[0]
    var setStatus = statusHook[1]
    var projectsHook = React.useState(null)
    var projects = projectsHook[0]
    var setProjects = projectsHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var busyHook = React.useState(false)
    var busy = busyHook[0]
    var setBusy = busyHook[1]
    var selectedHook = React.useState(null)
    var selected = selectedHook[0]
    var setSelected = selectedHook[1]
    var modeHook = React.useState('local')
    var mode = modeHook[0]
    var setMode = modeHook[1]
    var tickHook = React.useState(0)
    var tick = tickHook[0]
    var setTick = tickHook[1]
    var tabHook = React.useState('issues')
    var tab = tabHook[0]
    var setTab = tabHook[1]
    var searchHook = React.useState('')
    var search = searchHook[0]
    var setSearch = searchHook[1]
    var platformFilterHook = React.useState('all')
    var platformFilter = platformFilterHook[0]
    var setPlatformFilter = platformFilterHook[1]
    var projectsNoteHook = React.useState(null)
    var projectsNote = projectsNoteHook[0]
    var setProjectsNote = projectsNoteHook[1]
    var projectPageHook = React.useState(1)
    var projectPage = projectPageHook[0]
    var setProjectPage = projectPageHook[1]
    var projectMoreHook = React.useState(false)
    var projectMore = projectMoreHook[0]
    var setProjectMore = projectMoreHook[1]
    var remoteLoadedHook = React.useState(false)
    var remoteLoaded = remoteLoadedHook[0]
    var setRemoteLoaded = remoteLoadedHook[1]
    var pendingRemoteHook = React.useState('')
    var pendingRemote = pendingRemoteHook[0]
    var setPendingRemote = pendingRemoteHook[1]
    var loadSeq = React.useRef(0)
    var load = React.useCallback(function () {
      var seq = ++loadSeq.current
      setBusy(true)
      setError(null)
      setRemoteLoaded(true)
      Promise.all([api('status'), api('projects')]).then(function (results) {
        if (seq !== loadSeq.current) return
        setStatus(results[0])
        setProjects(results[1].items)
        setProjectPage(1)
        setProjectMore(!!(results[1].page && results[1].page.nextPage))
        var fails = results[1].failures || []
        setProjectsNote(fails.length ? t('projects.partial') + ' ' + fails.map(function (f) { return (f.platform === 'github' ? 'GitHub' : 'Gitee') + ': ' + f.message }).join('; ') : null)
        setSelected(function (prev) {
          if (prev) return prev
          if (!pendingRemote) return prev
          var hit = (results[1].items || []).filter(function (p) { return p.path === pendingRemote })[0]
          return hit || prev
        })
        setPendingRemote('')
        setBusy(false)
      }).catch(function (err) { if (seq !== loadSeq.current) return; setError(err); setBusy(false) })
    }, [pendingRemote])
    // Local-first: GitHub/Gitee are only contacted after the user opens the remote tab.
    React.useEffect(function () {
      if (mode === 'remote' && !remoteLoaded) load()
    }, [mode, remoteLoaded, load])

    function loadMore() {
      if (busy) return
      var seq = ++loadSeq.current
      var next = projectPage + 1
      setBusy(true)
      api('projects?page=' + next).then(function (result) {
        if (seq !== loadSeq.current) return
        setProjects(function (prev) { return (prev || []).concat(result.items || []) })
        setProjectPage(next)
        setProjectMore(!!(result.page && result.page.nextPage))
        setBusy(false)
      }).catch(function (err) { if (seq !== loadSeq.current) return; setError(err); setBusy(false) })
    }

    var filtered = (projects || []).filter(function (p) {
      if (platformFilter !== 'all' && p.platform !== platformFilter) return false
      if (search && !p.path.toLowerCase().includes(search.toLowerCase())) return false
      return true
    })
    var policy = status ? status.policy : { writeEnabled: false }
    var selectedWritable = policy.writeEnabled === true && (!policy.allowRepos || policy.allowRepos.length === 0 || policy.allowRepos.indexOf(selected ? selected.path : '') !== -1)
    var caps = selected && status && status.capabilities ? status.capabilities[selected.platform] : null
    function openRemoteForLocal(repo) {
      var hit = (projects || []).filter(function (p) { return p.platform === repo.platform && p.path === repo.slug })[0]
      if (hit) setSelected(hit)
      else setPendingRemote(repo.slug || '')
      setMode('remote')
      setTab('issues')
    }
    return h('div', { className: 'dtr-root' },
      h('style', null, CSS),
      h('div', { className: 'dtr-shell' },
        h('div', { className: 'dtr-header' },
          h('div', { className: 'dtr-heading' },
            h('span', { className: 'dtr-brand', 'aria-hidden': 'true' }, h(EntryIcon, { size: 24 })),
            h('div', null,
              h('div', { className: 'dtr-eyebrow' }, 'DSH · Project tracker'),
              h('h2', { className: 'dtr-title' }, t('page.title')),
              h('div', { className: 'dtr-subtitle' }, t('page.subtitle')))),
          h('div', { className: 'dtr-header-actions' },
            h('button', { type: 'button', className: 'dtr-btn', onClick: function () { if (mode === 'local' || mode === 'tickets' || mode === 'inbox' || mode === 'review') setTick(function (t) { return t + 1 }); else load() }, disabled: mode === 'remote' && busy }, h(Glyph, { name: 'refresh' }), t('refresh')))),
        h('div', { className: 'dtr-modebar', role: 'tablist' },
          h('button', { type: 'button', role: 'tab', 'aria-selected': mode === 'local', className: 'dtr-modebtn' + (mode === 'local' ? ' active' : ''), onClick: function () { setMode('local') } }, t('mode.local')),
          h('button', { type: 'button', role: 'tab', 'aria-selected': mode === 'remote', className: 'dtr-modebtn' + (mode === 'remote' ? ' active' : ''), onClick: function () { setMode('remote') } }, t('mode.remote')),
          h('button', { type: 'button', role: 'tab', 'aria-selected': mode === 'tickets', className: 'dtr-modebtn' + (mode === 'tickets' ? ' active' : ''), onClick: function () { setMode('tickets') } }, t('mode.tickets')),
          h('button', { type: 'button', role: 'tab', 'aria-selected': mode === 'inbox', className: 'dtr-modebtn' + (mode === 'inbox' ? ' active' : ''), onClick: function () { setMode('inbox') } }, t('mode.inbox')),
          h('button', { type: 'button', role: 'tab', 'aria-selected': mode === 'review', className: 'dtr-modebtn' + (mode === 'review' ? ' active' : ''), onClick: function () { setMode('review') } }, t('mode.review'))),
        mode === 'review' ? h(React.Fragment, null, h(WeeklyDigestView, { tick: tick }), h(MilestoneProgressView, { tick: tick })) : mode === 'inbox' ? h(InboxView, { tick: tick }) : mode === 'tickets' ? h(TicketsView, { tick: tick, onChanged: function () {} }) : mode === 'local' ? h(LocalView, { tick: tick, onOpenRemote: openRemoteForLocal }) : h(React.Fragment, null,
        h('div', { className: 'dtr-status' },
          status ? status.accounts.map(function (a) {
            return h('span', { key: a.platform, className: 'dtr-chip ' + (a.authenticated ? 'ok' : 'bad') },
              h('span', { className: 'dot' }),
              a.platform === 'github' ? 'GitHub' : 'Gitee',
              a.authenticated ? (a.login ? ' · ' + a.login : ' ' + t('accounts.ok')) : ' ' + t('accounts.fail'))
          }) : null,
          status && status.accounts.length === 0 ? h('span', { className: 'dtr-chip bad' }, h('span', { className: 'dot' }), t('accounts.none')) : null,
          h('span', { className: 'dtr-chip ' + (policy.writeEnabled ? 'warn' : 'ok') }, h('span', { className: 'dot' }), policy.writeEnabled ? t('policy.writable') : t('policy.readonly')),
          policy.writeEnabled && policy.dryRun ? h('span', { className: 'dtr-chip warn' }, t('policy.dryrun')) : null),
        h(ErrorBanner, { error: error }),
        h('div', { className: 'dtr-grid' },
          h('div', { className: 'dtr-card dtr-repos-card' },
            h('h3', null, t('projects')),
            h('input', { className: 'dtr-input', placeholder: t('projects.search'), value: search, onChange: function (e) { setSearch(fieldValue(e)) }, 'aria-label': t('projects.search'), style: { marginBottom: '10px' } }),
            h(Segmented, { options: [{ value: 'all', label: t('projects.all'), active: platformFilter === 'all' }, { value: 'github', label: 'GitHub', active: platformFilter === 'github' }, { value: 'gitee', label: 'Gitee', active: platformFilter === 'gitee' }], onChange: setPlatformFilter }),
            projectsNote ? h('div', { className: 'dtr-note' }, projectsNote) : null,
            projects === null ? error ? h(Empty, { icon: 'inbox' }, t('projects.failed')) : h(Empty, { loading: true }, t('loading')) : filtered.length === 0 ? h(Empty, { icon: 'inbox' }, t('projects.empty')) : h('div', { className: 'dtr-repos' },
              filtered.map(function (p) {
                var active = selected && projectKey(selected) === projectKey(p)
                return h('button', { key: projectKey(p), type: 'button', className: 'dtr-repo' + (active ? ' active' : ''), 'aria-pressed': !!active, onClick: function () { setSelected(p); setError(null) } },
                  h('div', { className: 'name' }, p.path, p.private ? h(Badge, null, t('projects.private')) : null),
                  h('div', { className: 'meta' }, h('span', { className: 'dtr-badge ' + p.platform }, p.platform === 'github' ? 'GitHub' : 'Gitee'), h('span', { className: 'dtr-branch' }, h(Glyph, { name: 'branch', size: 12 }), p.defaultBranch || '')))
              }),
              projectMore ? h('button', { type: 'button', className: 'dtr-btn', onClick: loadMore, disabled: busy, style: { marginTop: '10px' } }, t('projects.more')) : null)),
          h('div', { className: 'dtr-card dtr-main' },
            selected ? h('div', null,
              h('div', { className: 'dtr-detail-head dtr-repo-head' },
                h('div', { className: 'dtr-repo-title' }, selected.path),
                h(PlatformBadge, { platform: selected.platform }),
                selected.webUrl ? h('a', { href: selected.webUrl, target: '_blank', rel: 'noreferrer', 'aria-label': 'GitHub / Gitee ↗' }, h(Glyph, { name: 'external', size: 14 })) : null),
              !policy.writeEnabled ? h('div', { className: 'dtr-note' }, t('write.disabled')) : !selectedWritable ? h('div', { className: 'dtr-note' }, t('write.not.allowed')) : null,
              h('div', { className: 'dtr-tabs', role: 'tablist', style: { marginTop: '12px', marginBottom: '14px' } },
                [['issues', t('tabs.issues'), 'issue'], ['milestones', t('tabs.milestones'), 'milestone'], ['pulls', t('tabs.pulls'), 'pull']].map(function (item) {
                  return h('button', { key: item[0], type: 'button', role: 'tab', 'aria-selected': tab === item[0], className: 'dtr-tab' + (tab === item[0] ? ' active' : ''), onClick: function () { setTab(item[0]) } }, h(Glyph, { name: item[2] }), item[1])
                })),
              tab === 'issues' ? h(IssuesView, { key: projectKey(selected), project: selected, writeEnabled: selectedWritable, caps: caps }) : tab === 'milestones' ? h(MilestonesView, { key: projectKey(selected), project: selected, writeEnabled: selectedWritable, caps: caps }) : h(PullsView, { key: projectKey(selected), project: selected, writeEnabled: selectedWritable, caps: caps })) : h(Empty, { icon: 'inbox' }, t('projects.select')))))))
  }

  function factory(require) {
    React = require('react')
    h = React.createElement
    return {
      name: PACKAGE + '-client',
      inject: ['slots', 'layout'],
      apply: function (ctx) {
        var disposers = []
        disposers.push(ctx.slots.inject('sidebar.panellist', function () {
          return ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 41, label: function () { return t('entry.label') }, locale: NS }, EntryIcon)
        }))
        disposers.push(ctx.slots.inject('main', function () {
          return ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS }, TrackerPage)
        }))
        // One page in the official DSH Settings shell: tokens and governance policy.
        disposers.push(ctx.slots.inject('settings.section', function () {
          return ctx.slots.register({ name: 'settings.section', id: PANEL_ID, order: 60, label: function () { return t('settings.nav') }, locale: NS, module: PACKAGE }, TrackerSettingsSection)
        }))
        disposers.push(ctx.slots.inject('settings.section.icon', function () {
          return ctx.slots.register({ name: 'settings.section.icon', id: PANEL_ID, order: 60, label: function () { return t('settings.nav') }, locale: NS, module: PACKAGE }, EntryIcon)
        }))
        // Optional: DSH's official desktop opener for "open in file manager". When the
        // composition has no desktopFiles service, the button reports unsupported — the
        // page still works (copy path is pure browser clipboard).
        try {
          if (typeof ctx.inject === 'function') {
            ctx.inject(['remote.desktopFiles'], function (child) {
              try {
                var svc = child && child.remote && child.remote.desktopFiles
                if (svc && typeof svc.open === 'function') {
                  localDesktopOpener = svc
                  if (typeof child.effect === 'function') child.effect(function () { return function () { if (localDesktopOpener === svc) localDesktopOpener = null } }, 'dsh-tracker: desktop opener')
                }
              } catch (err) {}
            })
          }
        } catch (err) {}
        ctx.effect(function () {
          return function () {
            for (var i = 0; i < disposers.length; i++) { try { disposers[i]() } catch (err) {} }
          }
        }, 'dsh-tracker: slots')
      }
    }
  }

  /* ---- Local-first "My projects" view: read-only git state of local repositories ---- */

  function LocalStat(props) {
    return h('div', { className: 'dtr-stat' + (props.alert ? ' alert' : '') },
      h('div', { className: 'dtr-stat-num' }, props.value),
      h('div', { className: 'dtr-stat-label' }, props.label),
      props.hint ? h('div', { className: 'dtr-stat-hint' }, props.hint) : null)
  }

  function changeTone(code) {
    if (code === '??') return 'new'
    if (code.indexOf('D') >= 0) return 'del'
    if (code.indexOf('R') >= 0) return 'ren'
    return 'mod'
  }

  function LocalView(props) {
    var tick = props.tick
    var onOpenRemote = props.onOpenRemote
    var snapHook = React.useState(null)
    var snap = snapHook[0]
    var setSnap = snapHook[1]
    var loadingHook = React.useState(true)
    var loading = loadingHook[0]
    var setLoading = loadingHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var filterHook = React.useState('attention')
    var filter = filterHook[0]
    var setFilter = filterHook[1]
    var qHook = React.useState('')
    var q = qHook[0]
    var setQ = qHook[1]
    var selectedHook = React.useState(null)
    var selected = selectedHook[0]
    var setSelected = selectedHook[1]
    var detailHook = React.useState(null)
    var detail = detailHook[0]
    var setDetail = detailHook[1]
    var detailLoadingHook = React.useState(false)
    var detailLoading = detailLoadingHook[0]
    var setDetailLoading = detailLoadingHook[1]
    var detailErrorHook = React.useState(null)
    var detailError = detailErrorHook[0]
    var setDetailError = detailErrorHook[1]
    var reqRef = React.useRef(0)
    var loadRef = React.useRef(0)
    var noticeHook = React.useState(null)
    var notice = noticeHook[0]
    var setNotice = noticeHook[1]
    var prefsHook = React.useState({})
    var prefs = prefsHook[0]
    var setPrefs = prefsHook[1]
    var showIgnoredHook = React.useState(false)
    var showIgnored = showIgnoredHook[0]
    var setShowIgnored = showIgnoredHook[1]
    var groupFilterHook = React.useState('all')
    var groupFilter = groupFilterHook[0]
    var setGroupFilter = groupFilterHook[1]

    var loadPrefs = React.useCallback(function () {
      api('local/prefs').then(function (value) { setPrefs((value && value.repos) || {}) }).catch(function () {})
    }, [])
    React.useEffect(function () { loadPrefs() }, [tick, loadPrefs])

    function savedPrefs(value) {
      if (value && value.repos) setPrefs(value.repos)
      loadPrefs()
    }

    var load = React.useCallback(function (force) {
      var seq = ++loadRef.current
      setLoading(true)
      setError(null)
      api('local' + (force ? '?refresh=1' : ''))
        .then(function (value) {
          if (seq !== loadRef.current) return
          setSnap(value)
          setLoading(false)
        })
        .catch(function (err) {
          if (seq !== loadRef.current) return
          setError(err); setLoading(false)
        })
    }, [])

    React.useEffect(function () { load(tick > 0) }, [tick, load])

    var repos = (snap && snap.repos) || []
    // Attention comes from the Host (server knows the configured rules); old Hosts without
    // the field fall back to the original dirty || ahead rule so nothing breaks.
    var isAttention = function (r) { return r.attention ? r.attention.needs === true : r.changed.length > 0 || r.ahead > 0 }
    var reasonsOf = function (r) { return r.attention && r.attention.reasons ? r.attention.reasons : [] }
    var attention = repos.filter(isAttention)
    var visible = repos.filter(function (r) {
      var pref = prefs[r.dir] || {}
      if (pref.ignored && !showIgnored) return false
      if (groupFilter !== 'all' && (pref.group || '') !== groupFilter) return false
      if (filter === 'attention' && !isAttention(r)) return false
      if (filter === 'dirty' && !(r.changed.length > 0)) return false
      if (filter === 'ahead' && !(r.ahead > 0)) return false
      if (q) {
        var needle = q.toLowerCase()
        if (r.name.toLowerCase().indexOf(needle) < 0 && r.dir.toLowerCase().indexOf(needle) < 0 && (r.slug || '').toLowerCase().indexOf(needle) < 0) return false
      }
      return true
    })
    visible = sortVisibleRepos(visible, prefs)

    // Auto-select the first repo that needs attention (or the first repo).
    React.useEffect(function () {
      if (!snap) return
      if (selected && repos.some(function (r) { return r.dir === selected })) {
        if (detail && detail.dir === selected) return
      } else if (repos.length) {
        var pick = attention.length ? attention[0].dir : repos[0].dir
        setSelected(pick)
      } else {
        setSelected(null)
        setDetail(null)
      }
    }, [snap])

    React.useEffect(function () {
      if (!selected) { setDetail(null); return }
      var token = ++reqRef.current
      setDetailLoading(true)
      setDetailError(null)
      api('local/repo?dir=' + encodeURIComponent(selected))
        .then(function (value) { if (token === reqRef.current) { setDetail(value); setDetailLoading(false) } })
        .catch(function (err) { if (token === reqRef.current) { setDetailError(err); setDetailLoading(false) } })
    }, [selected, tick])

    function pick(repo) { setSelected(repo.dir) }

    if (loading && !snap) {
      return h('div', { className: 'dtr-card dtr-main' }, h(Empty, { loading: true }, t('local.loading')))
    }
    if (error && !snap) {
      return h('div', { className: 'dtr-card dtr-main' }, h(ErrorBanner, { error: error }),
        h('div', { className: 'dtr-row-actions' }, h('button', { type: 'button', className: 'dtr-btn', onClick: function () { load(true) } }, t('refresh'))))
    }
    var counts = (snap && snap.counts) || { total: 0, dirty: 0, ahead: 0, noUpstream: 0, noCommits: 0 }
    if (!snap) return null

    return h('div', { className: 'dtr-local' },
      h('div', { className: 'dtr-stats' },
        h(LocalStat, { value: counts.total, label: t('local.stat.total'), hint: snap.roots && snap.roots.length ? snap.source === 'config' ? t('local.scope') + ': localRoots' : t('local.scope') + ': DSH workspaces' : t('local.empty.all') }),
        h(LocalStat, { value: attention.length, label: t('local.stat.attention'), alert: attention.length > 0, hint: t('local.stat.attention.hint') }),
        h(LocalStat, { value: counts.dirty, label: t('local.stat.dirty') }),
        h(LocalStat, { value: counts.ahead, label: t('local.stat.ahead') }),
        h(LocalStat, { value: counts.noUpstream, label: t('local.stat.noupstream') })),
      error ? h(ErrorBanner, { error: error }) : null,
      repoCountIsZero(snap) ? h('div', { className: 'dtr-card dtr-main' },
        h(Empty, { icon: 'inbox' }, t('local.empty.all')),
        h('p', { className: 'dtr-set-hint', style: { textAlign: 'center', margin: '0 auto 6px', maxWidth: '560px' } }, t('local.empty.hint'))) :
      h('div', { className: 'dtr-lgrid' },
        h('div', { className: 'dtr-card dtr-lside' },
          h('div', { className: 'dtr-lside-head' },
            h('h3', null, t('mode.local')),
            h('span', { className: 'dtr-lcount' }, visible.length + ' / ' + repos.length)),
          h('input', { className: 'dtr-input', placeholder: t('local.search'), value: q, 'aria-label': t('local.search'), onChange: function (e) { setQ(fieldValue(e)) }, style: { marginBottom: '10px' } }),
          h('div', { className: 'dtr-lfilter', role: 'tablist' },
            [['attention', t('local.filter.attention') + ' ' + attention.length], ['all', t('local.filter.all') + ' ' + repos.length], ['dirty', t('local.filter.dirty') + ' ' + counts.dirty], ['ahead', t('local.filter.ahead') + ' ' + counts.ahead]].map(function (item) {
              return h('button', { key: item[0], type: 'button', role: 'tab', 'aria-selected': filter === item[0], className: 'dtr-lfilter-btn' + (filter === item[0] ? ' active' : ''), onClick: function () { setFilter(item[0]) } }, item[1])
            })),
          h('div', { className: 'dtr-lfilter dtr-prefs-filter' },
            ['all'].concat(groupNames(prefs)).map(function (g) {
              return h('button', { key: g, type: 'button', className: 'dtr-lfilter-btn' + (groupFilter === g ? ' active' : ''), onClick: function () { setGroupFilter(g) } }, g === 'all' ? t('local.prefs.allGroups') : g)
            }),
            h('button', { type: 'button', className: 'dtr-lfilter-btn' + (showIgnored ? ' active' : ''), onClick: function () { setShowIgnored(!showIgnored) } }, showIgnored ? t('local.prefs.hideIgnored') : t('local.prefs.showIgnored'))),
          visible.length === 0 ? h(Empty, { icon: 'inbox' }, filter === 'attention' ? t('local.empty.attention') : t('local.empty.all')) :
          h('div', { className: 'dtr-lrepos' }, visible.map(function (repo) {
            var active = selected === repo.dir
            var flags = []
            if (repo.changed.length) flags.push(h('span', { key: 'd', className: 'dtr-lbadge dirty' }, t('local.dirty') + ' ' + repo.changed.length))
            if (repo.ahead) flags.push(h('span', { key: 'a', className: 'dtr-lbadge ahead' }, t('local.ahead') + ' ' + repo.ahead))
            if (repo.behind) flags.push(h('span', { key: 'b', className: 'dtr-lbadge muted' }, t('local.behind') + ' ' + repo.behind))
            if (!repo.upstream) flags.push(h('span', { key: 'n', className: 'dtr-lbadge muted' }, t('local.noUpstream')))
            if (reasonsOf(repo).indexOf('behind') >= 0) flags.push(h('span', { key: 'ab', className: 'dtr-lbadge dirty' }, t('local.attention.behind')))
            if (reasonsOf(repo).indexOf('no-upstream') >= 0) flags.push(h('span', { key: 'an', className: 'dtr-lbadge dirty' }, t('local.attention.noUpstream')))
            if (reasonsOf(repo).indexOf('stale') >= 0) flags.push(h('span', { key: 'as', className: 'dtr-lbadge dirty' }, t('local.attention.stale') + (repo.attention.staleDays != null ? ' ' + repo.attention.staleDays + t('local.attention.days') : '')))
            return h('button', { key: repo.dir, type: 'button', className: 'dtr-lrepo' + (active ? ' active' : ''), 'aria-pressed': !!active, onClick: function () { pick(repo) } },
              h('div', { className: 'dtr-lrepo-top' },
                h('span', { className: 'dtr-lrepo-name' }, repo.name),
                h('span', { className: 'dtr-lrepo-date' }, repo.lastCommit && repo.lastCommit.date ? repo.lastCommit.date : t('local.noCommits'))),
              h('div', { className: 'dtr-lrepo-meta' },
                h('span', { className: 'dtr-lrepo-branch' }, h(Glyph, { name: 'branch', size: 12 }), repo.branch),
                repo.platform ? h('span', { className: 'dtr-lrepo-host' }, repo.platform === 'github' ? 'GitHub' : 'Gitee') : null),
              flags.length ? h('div', { className: 'dtr-lrepo-flags' }, flags) : h('div', { className: 'dtr-lrepo-flags' }, h('span', { className: 'dtr-lbadge clean' }, t('local.clean'))),
              repo.lastCommit && repo.lastCommit.subject ? h('div', { className: 'dtr-lrepo-subject' }, repo.lastCommit.subject) : null)
          }))),
        h('div', { className: 'dtr-card dtr-main dtr-ldetail' },
          !selected ? h(Empty, { icon: 'inbox' }, t('local.detail.none')) : detailLoading && (!detail || detail.dir !== selected) ? h(Empty, { loading: true }, t('local.loading')) :
          detailError ? h('div', null, h(ErrorBanner, { error: detailError })) :
          detail ? h(LocalDetail, { repo: detail, onOpenRemote: onOpenRemote, notice: notice, setNotice: setNotice, pref: prefs[detail.dir], onPrefsSaved: savedPrefs }) : null)),
      h('p', { className: 'dtr-lnote' }, t('local.readonly')))
  }

  function groupNames(prefs) {
    var names = []
    Object.keys(prefs || {}).forEach(function (dir) {
      var g = prefs[dir] && prefs[dir].group
      if (g && names.indexOf(g) < 0) names.push(g)
    })
    return names.sort()
  }

  /* Local ↔ remote branch links (#29): current local branch → matching PRs → closing issues. On demand only. */
  function LocalLinks(props) {
    var dir = props.dir
    var linksHook = React.useState(null)
    var links = linksHook[0]
    var setLinks = linksHook[1]
    var loadingHook = React.useState(false)
    var loading = loadingHook[0]
    var setLoading = loadingHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var seqRef = React.useRef(0)

    React.useEffect(function () {
      seqRef.current++
      setLinks(null)
      setError(null)
      setLoading(false)
    }, [dir])

    function load() {
      var seq = ++seqRef.current
      setLoading(true)
      setError(null)
      api('local/links?dir=' + encodeURIComponent(dir))
        .then(function (value) { if (seq !== seqRef.current) return; setLinks(value); setLoading(false) })
        .catch(function (err) { if (seq !== seqRef.current) return; setError(err); setLoading(false) })
    }

    var stateLabel = function (s) { return t('links.state.' + s) || s }

    function row(key, href, num, title, extra) {
      return h('a', { key: key, className: 'dtr-link-row', href: href || '#', target: '_blank', rel: 'noreferrer' },
        h('span', { className: 'num' }, num),
        h('span', { className: 'dtr-link-title' }, title),
        extra || null)
    }

    var body = null
    if (links) {
      var pullRows = (links.pulls || []).map(function (p) {
        return row('pr-' + p.number, p.url, '!' + p.number, p.title,
          h('span', { className: 'dtr-link-meta' },
            h('span', { className: 'dtr-lbadge muted' }, stateLabel(p.state)),
            p.isDraft ? h('span', { className: 'dtr-lbadge muted' }, t('inbox.draft')) : null,
            p.head ? h('span', { className: 'dtr-link-branch' }, p.head + ' → ' + p.base) : null))
      })
      var issueRows = (links.issues || []).map(function (it) {
        return row('issue-' + it.number, it.url, '#' + it.number, it.title, h('span', { className: 'dtr-lbadge muted' }, stateLabel(it.state)))
      })
      body = h('div', null,
        (links.errors || []).length ? h('div', { className: 'dtr-note', role: 'status' }, links.errors.map(function (e) { return e.code + ': ' + e.message }).join('; ')) : null,
        links.supported === false ? null : h('div', null,
          h('div', { className: 'dtr-lsec-head' }, h('h4', null, t('links.pulls')), h('span', { className: 'dtr-lsec-count' }, (links.pulls || []).length)),
          pullRows.length === 0 ? h('p', { className: 'dtr-lzero' }, t('links.noPulls')) : h('div', { className: 'dtr-links' }, pullRows)),
        links.supported === false ? null : h('div', null,
          h('div', { className: 'dtr-lsec-head' }, h('h4', null, t('links.issues')), h('span', { className: 'dtr-lsec-count' }, (links.issues || []).length)),
          issueRows.length === 0 ? h('p', { className: 'dtr-lzero' }, t('links.noIssues')) : h('div', { className: 'dtr-links' }, issueRows)),
        (links.candidateIssueNumbers || []).length ? h('p', { className: 'dtr-lzero' }, t('links.candidates') + ': ' + links.candidateIssueNumbers.map(function (n) { return '#' + n }).join(' ')) : null)
    }

    return h('div', { className: 'dtr-lsec dtr-local-links' },
      h('div', { className: 'dtr-lsec-head' },
        h('h4', null, t('links.title')),
        h('button', { type: 'button', className: 'dtr-btn', onClick: load, disabled: loading }, loading ? t('loading') : links ? t('links.refresh') : t('links.find'))),
      h('p', { className: 'dtr-lzero' }, t('links.hint')),
      error ? h(ErrorBanner, { error: error }) : null,
      body)
  }

  function repoCountIsZero(snap) {
    return !snap || !snap.repos || snap.repos.length === 0
  }

  // Optional DSH desktop opener (ctx.remote.desktopFiles), injected by apply() when present.
  // Everything else (copy path) is pure browser clipboard — no Host write, no network.
  var localDesktopOpener = null

  function copyLocalPath(dir) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return navigator.clipboard.writeText(dir).then(function () { return true }, function () { return false })
      }
    } catch (err) {}
    try {
      var ta = document.createElement('textarea')
      ta.value = dir
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      var ok = document.execCommand('copy')
      document.body.removeChild(ta)
      return Promise.resolve(!!ok)
    } catch (err) { return Promise.resolve(false) }
  }

  function LocalDetail(props) {
    var repo = props.repo
    var notice = props.notice
    var setNotice = props.setNotice
    function notify(kind, text) { if (setNotice) setNotice({ kind: kind, text: text }) }
    function copyPath() {
      copyLocalPath(repo.dir).then(function (ok) {
        notify(ok ? 'ok' : 'err', ok ? t('local.action.copied') : t('local.action.copyFailed') + repo.dir)
      })
    }
    function openFolder() {
      if (!localDesktopOpener) { notify('err', t('local.action.unsupported')); return }
      try {
        localDesktopOpener.open({ path: repo.dir }).then(function (res) {
          if (res && res.ok === true) notify('ok', t('local.action.opened'))
          else notify('err', t('local.action.openFailed'))
        }, function () { notify('err', t('local.action.openFailed')) })
      } catch (err) { notify('err', t('local.action.openFailed')) }
    }
    var totalAdd = 0
    var totalDel = 0
    var stats = {}
    ;(repo.numstat || []).forEach(function (n) { stats[n.file] = n; if (n.add !== null) totalAdd += n.add; if (n.del !== null) totalDel += n.del })
    var codeLabel = { '??': 'NEW', M: 'MOD', A: 'ADD', D: 'DEL', R: 'REN', C: 'COPY', U: 'CONFLICT' }
    return h('div', { className: 'dtr-ldetail-body' },
      h('div', { className: 'dtr-ldetail-head' },
        h('div', { className: 'dtr-ldetail-title' },
          h('h3', { className: 'dtr-ldetail-name' }, repo.name),
          repo.platform ? h('span', { className: 'dtr-badge ' + repo.platform }, repo.platform === 'github' ? 'GitHub' : 'Gitee') : null,
          repo.private ? h('span', { className: 'dtr-badge' }, t('projects.private')) : null),
        h('div', { className: 'dtr-ldetail-path' }, repo.dir)),
      h('div', { className: 'dtr-ldetail-chips' },
        h('span', { className: 'dtr-lbadge muted' }, h(Glyph, { name: 'branch', size: 12 }), ' ' + repo.branch),
        repo.upstream ? h('span', { className: 'dtr-lbadge muted' }, repo.upstream) : h('span', { className: 'dtr-lbadge muted' }, t('local.noUpstream')),
        repo.ahead ? h('span', { className: 'dtr-lbadge ahead' }, '↑ ' + repo.ahead + ' ' + t('local.ahead')) : null,
        repo.behind ? h('span', { className: 'dtr-lbadge dirty' }, '↓ ' + repo.behind + ' ' + t('local.behind')) : null,
        repo.slug ? h('span', { className: 'dtr-ldetail-slug' }, repo.slug) : null),
      h('div', { className: 'dtr-ldetail-actions' },
        h(LocalPrefControls, { repo: repo, pref: props.pref, onSaved: props.onPrefsSaved }),
        h('button', { type: 'button', className: 'dtr-btn', onClick: copyPath }, t('local.action.copy')),
        h('button', { type: 'button', className: 'dtr-btn', onClick: openFolder }, t('local.action.openFolder')),
        repo.slug && props.onOpenRemote ? h('button', { type: 'button', className: 'dtr-btn', onClick: function () { props.onOpenRemote(repo) } }, h(Glyph, { name: 'external', size: 14 }), t('local.remote.open')) : null,
        notice ? h('span', { className: 'dtr-ldetail-remote-hint', role: notice.kind === 'err' ? 'alert' : 'status' }, notice.text) : null,
        repo.slug && props.onOpenRemote ? h('span', { className: 'dtr-ldetail-remote-hint' }, t('local.remote.hint')) : null),
      h('div', { className: 'dtr-lsec' },
        h('div', { className: 'dtr-lsec-head' },
          h('h4', null, t('local.changed')),
          h('span', { className: 'dtr-lsec-count' }, (repo.changed || []).length ? (repo.changed.length + (repo.numstat && repo.numstat.length ? ' · +' + totalAdd + ' −' + totalDel : '')) : '0')),
        (repo.changed || []).length === 0 ? h('p', { className: 'dtr-lzero' }, t('local.clean')) :
        h('ul', { className: 'dtr-filelist' }, repo.changed.map(function (c) {
          var st = stats[c.file] || {}
          return h('li', { key: c.file, className: 'dtr-file' },
            h('span', { className: 'dtr-codechip ' + changeTone(c.code) }, codeLabel[c.code] || c.code || '?'),
            h('span', { className: 'dtr-file-name' }, c.file),
            st.add !== undefined ? h('span', { className: 'dtr-filediff' }, h('span', { className: 'plus' }, '+' + st.add), h('span', { className: 'minus' }, '−' + st.del)) : null)
        }))),
      (repo.unpushed && repo.unpushed.length) ? h('div', { className: 'dtr-lsec' },
        h('div', { className: 'dtr-lsec-head' }, h('h4', null, t('local.unpushed')), h('span', { className: 'dtr-lsec-count' }, repo.unpushed.length)),
        h('ul', { className: 'dtr-commits' }, repo.unpushed.map(function (c) {
          return h('li', { key: c.sha }, h('code', null, c.sha), h('span', { className: 'dtr-commit-subject' }, c.subject), h('span', { className: 'dtr-commit-meta' }, c.date))
        }))) : null,
      h('div', { className: 'dtr-lsec' },
        h('div', { className: 'dtr-lsec-head' }, h('h4', null, t('local.recent')), h('span', { className: 'dtr-lsec-count' }, (repo.commits || []).length)),
        (repo.commits || []).length === 0 ? h('p', { className: 'dtr-lzero' }, t('local.noCommits')) :
        h('ul', { className: 'dtr-commits' }, repo.commits.slice(0, 8).map(function (c) {
          return h('li', { key: c.sha }, h('code', null, c.sha), h('span', { className: 'dtr-commit-subject' }, c.subject), h('span', { className: 'dtr-commit-meta' }, c.date))
        }))),
      h('div', { className: 'dtr-lsec' },
        h('div', { className: 'dtr-lsec-head' }, h('h4', null, t('local.branches')), h('span', { className: 'dtr-lsec-count' }, (repo.branches || []).length)),
        h('div', { className: 'dtr-branch-chips' }, (repo.branches || []).map(function (b) {
          return h('span', { key: b.name, className: 'dtr-branchchip' + (b.name === repo.branch ? ' current' : '') }, b.name === repo.branch ? '● ' : '', b.name)
        }))),
      h('div', { className: 'dtr-lsec' },
        h('div', { className: 'dtr-lsec-head' }, h('h4', null, t('local.remote'))),
        repo.remote ? h('code', { className: 'dtr-remoteurl' }, repo.remote) : h('p', { className: 'dtr-lzero' }, t('local.remote.none'))),
      h(LocalLinks, { dir: repo.dir }))
  }

  /* ---- M2 ticket view: durable work orders + worker sessions ---- */

  function TicketsView(props) {
    var onChanged = props.onChanged
    var tick = props.tick
    var listHook = React.useState(null)
    var list = listHook[0]
    var setList = listHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var busyHook = React.useState(false)
    var busy = busyHook[0]
    var setBusy = busyHook[1]
    var selectedHook = React.useState(null)
    var selected = selectedHook[0]
    var setSelected = selectedHook[1]
    var detailHook = React.useState(null)
    var detail = detailHook[0]
    var setDetail = detailHook[1]
    var stateFilterHook = React.useState('')
    var stateFilter = stateFilterHook[0]
    var setStateFilter = stateFilterHook[1]
    var titleHook = React.useState('')
    var newTitle = titleHook[0]
    var setNewTitle = titleHook[1]
    var bodyHook = React.useState('')
    var newBody = bodyHook[0]
    var setNewBody = bodyHook[1]
    var platformHook = React.useState('github')
    var newPlatform = platformHook[0]
    var setNewPlatform = platformHook[1]
    var projectHook = React.useState('')
    var newProject = projectHook[0]
    var setNewProject = projectHook[1]
    var numberHook = React.useState('')
    var newNumber = numberHook[0]
    var setNewNumber = numberHook[1]
    var noticeHook = React.useState(null)
    var notice = noticeHook[0]
    var setNotice = noticeHook[1]
    var timerRef = React.useRef(null)
    var listSeq = React.useRef(0)
    var detailSeq = React.useRef(0)
    var flowHook = React.useState(null)
    var flow = flowHook[0]
    var setFlow = flowHook[1]
    var flowSeq = React.useRef(0)

    var load = React.useCallback(function () {
      var seq = ++listSeq.current
      api('tickets' + (stateFilter ? '?state=' + encodeURIComponent(stateFilter) : ''))
        .then(function (value) { if (seq !== listSeq.current) return; setList(value); setError(null) })
        .catch(function (err) { if (seq !== listSeq.current) return; setError(err) })
    }, [stateFilter])

    // Fetch the currently selected ticket. Every detail fetch bumps detailSeq so an older,
    // slower response can never overwrite a newer one (the 3s timer overlaps with clicks and
    // with the list refresh).
    var loadDetail = React.useCallback(function () {
      if (!selected) { setDetail(null); return }
      var seq = ++detailSeq.current
      api('ticket?id=' + encodeURIComponent(selected))
        .then(function (value) { if (seq !== detailSeq.current) return; setDetail(value); setError(null) })
        .catch(function (err) { if (seq !== detailSeq.current) return; setError(err) })
    }, [selected])

    React.useEffect(function () { load() }, [load, tick])

    React.useEffect(function () {
      if (detail && detail.state === 'running') {
        // While a worker runs, refresh BOTH the list and the detail: the list total does not
        // change during a run, so the list effect alone never re-fetches the selected ticket.
        timerRef.current = setInterval(function () {
          load()
          loadDetail()
        }, 3000)
        return function () { if (timerRef.current) clearInterval(timerRef.current) }
      }
    }, [detail && detail.state, load, loadDetail])

    React.useEffect(function () { loadDetail() }, [loadDetail, tick, list && list.total])

    // Flow view (#6): derived stage + next steps from the Host. Missing route (older Host)
    // is treated as "no flow", never as an error for the ticket itself.
    React.useEffect(function () {
      if (!selected) { setFlow(null); return }
      var seq = ++flowSeq.current
      api('flow?id=' + encodeURIComponent(selected))
        .then(function (value) { if (seq === flowSeq.current) setFlow(value && value.ticketId ? value : null) })
        .catch(function () { if (seq === flowSeq.current) setFlow(null) })
    }, [selected, tick, detail && detail.updatedAt])

    function after() {
      load()
      loadDetail()
      if (onChanged) onChanged()
    }

    function create(runNow) {
      if (busy) return
      if (!newTitle.trim() || !newProject.trim()) { setNotice({ kind: 'err', text: t('tickets.new.title') + ' / ' + t('tickets.new.project') }); return }
      setBusy(true); setNotice(null)
      api('ticket/create', { method: 'POST', body: { platform: newPlatform, project: newProject.trim(), title: newTitle.trim(), body: newBody, number: newNumber.trim() || undefined } })
        .then(function (value) {
          setSelected(value.id); setNewTitle(''); setNewBody(''); setNewNumber('')
          if (runNow) return api('ticket/run', { method: 'POST', body: { id: value.id } })
          return null
        })
        .then(function () { setBusy(false); after() })
        .catch(function (err) { setBusy(false); setNotice({ kind: 'err', text: err.message }) })
    }

    function act(path, id) {
      if (busy) return
      setBusy(true); setNotice(null)
      api(path, { method: 'POST', body: { id: id } })
        .then(function () { setBusy(false); after() })
        .catch(function (err) { setBusy(false); setNotice({ kind: 'err', text: err.message }) })
    }

    function poll() {
      if (busy) return
      setBusy(true); setNotice(null)
      api('ticket/poll', { method: 'POST', body: {} })
        .then(function (value) { setBusy(false); setNotice({ kind: 'ok', text: t('tickets.poll') + ': ' + (value && value.created != null ? value.created : JSON.stringify(value).slice(0, 200)) }); after() })
        .catch(function (err) { setBusy(false); setNotice({ kind: 'err', text: err.message }) })
    }

    if (list && list.enabled === false) {
      return h('div', { className: 'dtr-card dtr-main' }, h(Empty, { icon: 'inbox' }, t('tickets.engine.off')))
    }
    var items = (list && list.items) || []
    var counts = { queued: 0, running: 0, done: 0, failed: 0 }
    for (var i = 0; i < items.length; i++) if (counts[items[i].state] != null) counts[items[i].state]++

    return h('div', null,
      h('div', { className: 'dtr-stats' },
        h('div', { className: 'dtr-stat' }, h('div', { className: 'dtr-stat-num' }, counts.queued), h('div', { className: 'dtr-stat-label' }, t('tickets.state.queued'))),
        h('div', { className: 'dtr-stat' + (counts.running > 0 ? ' alert' : '') }, h('div', { className: 'dtr-stat-num' }, counts.running), h('div', { className: 'dtr-stat-label' }, t('tickets.state.running'))),
        h('div', { className: 'dtr-stat' }, h('div', { className: 'dtr-stat-num' }, counts.done), h('div', { className: 'dtr-stat-label' }, t('tickets.state.done'))),
        h('div', { className: 'dtr-stat' + (counts.failed > 0 ? ' alert' : '') }, h('div', { className: 'dtr-stat-num' }, counts.failed), h('div', { className: 'dtr-stat-label' }, t('tickets.state.failed')))),
      h('p', { className: 'dtr-set-hint' }, t('tickets.hint')),
      error ? h(ErrorBanner, { error: error }) : null,
      notice ? h('div', { className: 'dtr-note' }, notice.text) : null,
      h('div', { className: 'dtr-lgrid' },
        h('div', { className: 'dtr-card dtr-lside' },
          h('div', { className: 'dtr-lside-head' }, h('h3', null, t('tickets.title')), h('span', { className: 'dtr-lcount' }, items.length)),
          h(Segmented, { options: [{ value: '', label: t('local.filter.all'), active: stateFilter === '' }, { value: 'queued', label: t('tickets.state.queued'), active: stateFilter === 'queued' }, { value: 'running', label: t('tickets.state.running'), active: stateFilter === 'running' }, { value: 'failed', label: t('tickets.state.failed'), active: stateFilter === 'failed' }, { value: 'done', label: t('tickets.state.done'), active: stateFilter === 'done' }], onChange: setStateFilter, busy: busy }),
          h('div', { className: 'dtr-row-actions', style: { margin: '8px 0' } }, h('button', { type: 'button', className: 'dtr-btn', disabled: busy, onClick: poll }, t('tickets.poll')), h('button', { type: 'button', className: 'dtr-btn', disabled: busy, onClick: function () { load() } }, t('tickets.refresh'))),
          items.length === 0 ? h(Empty, { icon: 'inbox' }, t('tickets.empty')) : h('div', { className: 'dtr-repos' },
            items.map(function (item) {
              return h('button', { key: item.id, type: 'button', className: 'dtr-repo' + (selected === item.id ? ' active' : ''), 'aria-pressed': selected === item.id, onClick: function () { setSelected(item.id) } },
                h('div', { className: 'name' }, item.title),
                h('div', { className: 'meta' }, h('span', { className: 'dtr-badge' }, t('tickets.state.' + item.state)), item.state === 'queued' && item.requiresApproval && item.approved !== true ? h('span', { className: 'dtr-badge' }, t('tickets.approval.badge')) : null, h('span', null, item.platform + ':' + item.project + (item.number ? ' #' + item.number : '')), h('span', null, t('tickets.trigger.' + item.trigger))))
            }))),
        h('div', { className: 'dtr-card dtr-main' },
          h('div', { className: 'dtr-tabs', role: 'tablist', style: { marginBottom: '12px' } }, h('button', { type: 'button', className: 'dtr-tab active' }, t('tickets.new'))),
          h('div', { className: 'dtr-form' },
            h('div', { className: 'dtr-form-row' },
              h('label', { className: 'dtr-field' }, h('span', null, t('tickets.new.platform')), h('select', { className: 'dtr-input', value: newPlatform, onChange: function (e) { setNewPlatform(fieldValue(e)) } }, h('option', { value: 'github' }, 'GitHub'), h('option', { value: 'gitee' }, 'Gitee'))),
              h('label', { className: 'dtr-field' }, h('span', null, t('tickets.new.project')), h('input', { className: 'dtr-input', value: newProject, placeholder: 'owner/repo', onChange: function (e) { setNewProject(fieldValue(e)) } }))),
            h('label', { className: 'dtr-field' }, h('span', null, t('tickets.new.title')), h('input', { className: 'dtr-input', value: newTitle, onChange: function (e) { setNewTitle(fieldValue(e)) } })),
            h('div', { className: 'dtr-form-row' },
              h('label', { className: 'dtr-field' }, h('span', null, t('tickets.new.number')), h('input', { className: 'dtr-input', value: newNumber, onChange: function (e) { setNewNumber(fieldValue(e)) } }))),
            h('label', { className: 'dtr-field' }, h('span', null, t('tickets.new.body')), h('textarea', { className: 'dtr-input', rows: 3, value: newBody, onChange: function (e) { setNewBody(fieldValue(e)) } })),
            h('div', { className: 'dtr-row-actions' },
              h('button', { type: 'button', className: 'dtr-btn', disabled: busy, onClick: function () { create(false) } }, t('tickets.new.create')),
              h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy, onClick: function () { create(true) } }, t('tickets.new.createRun'))))),
      selected ? h('div', { className: 'dtr-card', style: { marginTop: '12px' } },
        detail ? h('div', null,
          h('div', { className: 'dtr-detail-head' }, h('h3', null, detail.id), h('span', { className: 'dtr-badge' }, t('tickets.state.' + detail.state))),
          h('p', { className: 'dtr-note' }, detail.platform + ':' + detail.project + (detail.number ? ' #' + detail.number : '') + ' · ' + detail.title),
          flow ? h('div', { className: 'dtr-note' }, h('span', { className: 'dtr-badge' }, t('tickets.flow.stage') + ': ' + (t('tickets.flow.stage.' + flow.stage) === 'tickets.flow.stage.' + flow.stage ? flow.stage : t('tickets.flow.stage.' + flow.stage)))) : null,
          detail.state === 'queued' && detail.requiresApproval && detail.approved !== true ? h('div', { className: 'dtr-note', role: 'status' }, t('tickets.approval.pending')) : null,
          detail.state === 'queued' ? h('div', { className: 'dtr-row-actions' }, h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy, onClick: function () { act('ticket/run', detail.id) } }, detail.requiresApproval && detail.approved !== true ? t('tickets.run.confirm') : t('tickets.run')), h('button', { type: 'button', className: 'dtr-btn danger', disabled: busy, onClick: function () { act('ticket/cancel', detail.id) } }, t('tickets.cancel'))) : null,
          detail.state === 'running' ? h('div', { className: 'dtr-row-actions' }, h('button', { type: 'button', className: 'dtr-btn danger', disabled: busy, onClick: function () { act('ticket/cancel', detail.id) } }, t('tickets.cancel')), h('span', { className: 'dtr-set-hint' }, t('tickets.run.hint'))) : null,
          detail.state === 'failed' || detail.state === 'cancelled' ? h('div', { className: 'dtr-row-actions' }, h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy, onClick: function () { act('ticket/retry', detail.id) } }, t('tickets.retry'))) : null,
          detail.error ? h('div', { className: 'dtr-error', role: 'alert' }, detail.error) : null,
          detail.warning ? h('div', { className: 'dtr-note' }, detail.warning) : null,
          detail.summary ? h('div', null, h('h4', null, t('tickets.detail.summary')), h('pre', { className: 'dtr-pre' }, String(detail.summary).slice(0, 6000))) : null,
          h('div', { className: 'dtr-kv' },
            detail.sessionId ? h('div', null, t('tickets.detail.session') + ': ' + detail.sessionId) : null,
            detail.worktree && detail.worktree.branch ? h('div', null, t('tickets.detail.branch') + ': ' + detail.worktree.branch) : null,
            detail.worktree && detail.worktree.path ? h('div', null, t('tickets.detail.worktree') + ': ' + detail.worktree.path) : null,
            detail.prNumber ? h('div', null, t('tickets.detail.pr') + ': #' + detail.prNumber + ' ' + (detail.prUrl || '')) : null,
            detail.commits != null ? h('div', null, t('tickets.detail.commits') + ': ' + detail.commits) : null,
            detail.attempts != null ? h('div', null, t('tickets.detail.attempts') + ': ' + detail.attempts) : null,
            detail.workerSandbox ? h('div', null, t('tickets.detail.sandbox') + ': ' + detail.workerSandbox) : null,
            detail.verification ? h('div', null, t('tickets.detail.verify') + ': ' + (detail.verification.ok ? t('tickets.detail.verify.ok') : t('tickets.detail.verify.failed')) + ' · ' + detail.verification.command + (detail.verification.ok ? '' : ' · ' + String(detail.verification.reason ?? ''))) : null),
          flow && flow.nextSteps && flow.nextSteps.length ? h('div', null, h('h4', null, t('tickets.flow.next')), h('ul', { className: 'dtr-commits' }, flow.nextSteps.map(function (s, i) { return h('li', { key: 'next-' + i }, h('span', { className: 'dtr-commit-subject' }, s)) }))) : null,
          flow && flow.readiness ? h('div', { className: 'dtr-note' }, t('tickets.flow.readiness') + ': ' + (flow.readiness.ready ? (flow.readiness.uncertain ? t('pulls.readiness.readyWithUnknown') : t('pulls.readiness.ready')) : t('pulls.readiness.notReady')) + (flow.readiness.blockers.length ? ' · ' + flow.readiness.blockers.join(', ') : '')) : null,
          detail.history && detail.history.length ? h('div', null, h('h4', null, t('tickets.detail.history')), h('ul', { className: 'dtr-commits' }, detail.history.slice(-20).map(function (entry, index) { return h('li', { key: index }, h('span', { className: 'dtr-commit-subject' }, '[' + entry.state + '] ' + entry.note), h('span', { className: 'dtr-commit-meta' }, String(entry.at).slice(0, 19).replace('T', ' '))) }))) : null
        ) : h(Empty, { loading: true }, t('loading'))
      ) : h('div', { className: 'dtr-card', style: { marginTop: '12px' } }, h(Empty, { icon: 'inbox' }, t('tickets.select')))
    )
    )
  }

  /* ---- Read-only cross-repo inbox (#26): assigned to me / review requested / my PR CI failing ---- */

  var INBOX_BUCKETS = [
    { key: 'assigned', label: 'inbox.bucket.assigned', icon: 'inbox' },
    { key: 'reviewRequested', label: 'inbox.bucket.reviewRequested', icon: 'review' },
    { key: 'ciFailing', label: 'inbox.bucket.ciFailing', icon: 'check' }
  ]

  function InboxView(props) {
    var tick = props.tick
    var dataHook = React.useState(null)
    var data = dataHook[0]
    var setData = dataHook[1]
    var loadingHook = React.useState(true)
    var loading = loadingHook[0]
    var setLoading = loadingHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var seqRef = React.useRef(0)

    var load = React.useCallback(function () {
      var seq = ++seqRef.current
      setLoading(true)
      setError(null)
      api('inbox')
        .then(function (value) {
          if (seq !== seqRef.current) return
          setData(value)
          setLoading(false)
        })
        .catch(function (err) {
          if (seq !== seqRef.current) return
          setError(err)
          setLoading(false)
        })
    }, [])

    React.useEffect(function () { load() }, [tick, load])

    if (loading && !data) return h('div', { className: 'dtr-card dtr-main' }, h(Empty, { loading: true }, t('inbox.loading')))
    if (error && !data) {
      return h('div', { className: 'dtr-card dtr-main' },
        h(ErrorBanner, { error: error }),
        h('button', { type: 'button', className: 'dtr-btn', onClick: load }, h(Glyph, { name: 'refresh' }), t('refresh')))
    }
    var counts = (data && data.counts) || { assigned: 0, reviewRequested: 0, ciFailing: 0, total: 0 }
    var buckets = (data && data.buckets) || {}
    var errors = (data && data.errors) || []

    return h('div', { className: 'dtr-inbox' },
      h(ChangesStrip, { tick: tick }),
      h('div', { className: 'dtr-note' }, t('inbox.readonly')),
      errors.length ? h('div', { className: 'dtr-note' }, errors.map(function (e) { return (e.platform || '') + ' · ' + e.bucket + ': ' + e.message }).join('; ')) : null,
      INBOX_BUCKETS.map(function (bucket) {
        var items = buckets[bucket.key] || []
        return h('div', { key: bucket.key, className: 'dtr-card', style: { marginBottom: '12px' } },
          h('h3', null, h(Glyph, { name: bucket.icon }), ' ' + t(bucket.label) + ' (' + (counts[bucket.key] || 0) + ')'),
          items.length === 0
            ? h(Empty, { icon: 'inbox' }, t('inbox.empty'))
            : h('div', { className: 'dtr-repos' }, items.map(function (item, i) {
                var label = item.kind === 'pr' ? '!' + item.number : '#' + item.number
                var key = item.platform + '|' + item.project + '|' + item.number + '|' + i
                return h('a', { key: key, className: 'dtr-row dtr-inbox-row', href: item.url || '#', target: '_blank', rel: 'noreferrer' },
                  h('span', { className: 'num' }, label),
                  h('span', { className: 'dtr-inbox-body' },
                    h('span', { className: 'title' }, item.title),
                    h('span', { className: 'meta' },
                      h(PlatformBadge, { platform: item.platform }),
                      h('span', null, item.project),
                      item.isDraft ? h('span', { className: 'dtr-tag' }, t('inbox.draft')) : null,
                      item.author && item.author.login ? h('span', { className: 'dtr-author' }, item.author.login) : null,
                      item.updatedAt ? h('span', { className: 'dtr-time' }, shortTime(item.updatedAt)) : null)))
              })))
      }))
  }

  /* ---- "What changed since I last looked" (#31): a read-only digest + local-only cursor mark ---- */

  function ChangesStrip(props) {
    var tick = props.tick
    var dataHook = React.useState(null)
    var data = dataHook[0]
    var setData = dataHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var busyHook = React.useState(false)
    var busy = busyHook[0]
    var setBusy = busyHook[1]
    var noticeHook = React.useState('')
    var notice = noticeHook[0]
    var setNotice = noticeHook[1]
    var seqRef = React.useRef(0)

    var load = React.useCallback(function () {
      var seq = ++seqRef.current
      api('changes').then(function (value) {
        if (seq !== seqRef.current) return
        setData(value)
        setError(null)
      }).catch(function (err) { if (seq === seqRef.current) setError(err) })
    }, [])

    React.useEffect(function () { load() }, [tick, load])

    function mark() {
      setBusy(true)
      setNotice('')
      api('changes/mark', { method: 'POST', body: { platform: 'github' } }).then(function () {
        setBusy(false)
        setNotice(t('changes.marked'))
        load()
      }).catch(function (err) { setBusy(false); setError(err) })
    }

    if (error && !data) return h('div', { className: 'dtr-card', style: { marginBottom: '12px' } }, h(ErrorBanner, { error: error }))
    if (!data) return null
    return h('div', { className: 'dtr-card dtr-changes', style: { marginBottom: '12px' } },
      h('div', { className: 'dtr-lsec-head' },
        h('h3', null, t('changes.title')),
        h('button', { type: 'button', className: 'dtr-btn', onClick: mark, disabled: busy }, t('changes.mark'))),
      data.firstRun
        ? h('p', { className: 'dtr-lzero' }, t('changes.firstRun'))
        : h('div', null,
            h('p', { className: 'dtr-lzero' }, t('changes.since') + ' ' + String(data.since || '').replace('T', ' ').slice(0, 16) + ' · ' + (data.counts ? data.counts.total : 0) + ' ' + t('changes.items')),
            !data.items || !data.items.length ? h('p', { className: 'dtr-lzero' }, t('changes.none')) :
              h('div', { className: 'dtr-links' }, data.items.map(function (item, i) {
                var label = item.kind === 'pr' ? '!' + item.number : '#' + item.number
                return h('a', { key: (item.platform || '') + '|' + (item.project || '') + '|' + item.number + '|' + i, className: 'dtr-link-row', href: item.url || '#', target: '_blank', rel: 'noreferrer' },
                  h('span', { className: 'num' }, label),
                  h('span', { className: 'dtr-link-title' }, item.title || ''),
                  h('span', { className: 'dtr-lbadge muted' }, (item.platform || '') + ' ' + (item.project || '')),
                  h('span', { className: 'dtr-link-branch' }, shortTime(item.updatedAt)))
              }))),
      error ? h(ErrorBanner, { error: error }) : null,
      notice ? h('p', { className: 'dtr-lzero', role: 'status' }, notice) : null,
      h('p', { className: 'dtr-lzero' }, t('changes.readonly')))
  }

  /* ---- Review tab: read-only cross-repo milestone progress (#33) ---- */

  function MilestoneProgressView(props) {
    var tick = props.tick
    var stateHook = React.useState('all')
    var state = stateHook[0]
    var setState = stateHook[1]
    var dataHook = React.useState(null)
    var data = dataHook[0]
    var setData = dataHook[1]
    var loadingHook = React.useState(true)
    var loading = loadingHook[0]
    var setLoading = loadingHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var seqRef = React.useRef(0)

    var load = React.useCallback(function () {
      var seq = ++seqRef.current
      setLoading(true)
      setError(null)
      api('milestones/summary?state=' + state)
        .then(function (value) { if (seq !== seqRef.current) return; setData(value); setLoading(false) })
        .catch(function (err) { if (seq !== seqRef.current) return; setError(err); setLoading(false) })
    }, [state])

    React.useEffect(function () { load() }, [tick, load])

    if (loading && !data) return h('div', { className: 'dtr-card dtr-main' }, h(Empty, { loading: true }, t('review.loading')))
    if (error && !data) {
      return h('div', { className: 'dtr-card dtr-main' }, h(ErrorBanner, { error: error }),
        h('button', { type: 'button', className: 'dtr-btn', onClick: load }, t('refresh')))
    }
    if (!data) return null
    var counts = data.counts || { open: 0, closed: 0, overdue: 0, total: 0 }
    var items = data.items || []
    var errors = data.errors || []
    return h('div', { className: 'dtr-review' },
      h('div', { className: 'dtr-card dtr-main', style: { marginBottom: '12px' } },
        h('div', { className: 'dtr-lsec-head' },
          h('h3', null, t('review.title')),
          h('span', { className: 'dtr-lcount' }, t('review.counts') + ' ' + counts.total + ' · ' + t('milestones.open') + ' ' + counts.open + ' · ' + t('issues.closed') + ' ' + counts.closed + ' · ' + t('review.overdue') + ' ' + counts.overdue)),
        h('div', { className: 'dtr-toolbar' },
          h(Segmented, { options: [{ value: 'all', label: t('milestones.all'), active: state === 'all' }, { value: 'open', label: t('milestones.open'), active: state === 'open' }, { value: 'closed', label: t('issues.closed'), active: state === 'closed' }], onChange: setState }),
          h('span', { className: 'grow' }),
          h('button', { type: 'button', className: 'dtr-btn', onClick: load, disabled: loading }, h(Glyph, { name: 'refresh' }), t('refresh'))),
        errors.length ? h('div', { className: 'dtr-note', role: 'status' }, errors.map(function (e) { return (e.platform || '') + (e.project ? ' ' + e.project : '') + ': ' + (e.code || 'error') + ' — ' + (e.message || '') }).join('; ')) : null,
        h('p', { className: 'dtr-lzero' }, t('review.readonly')),
        items.length === 0 ? h(Empty, { icon: 'milestone' }, t('review.empty')) :
          h('div', { className: 'dtr-links' }, items.map(function (ms) {
            var pct = ms.percent === null ? 0 : ms.percent
            return h('div', { key: ms.platform + '|' + ms.project + '|' + ms.number, className: 'dtr-ms-row' },
              h('div', { className: 'dtr-ms-row-head' },
                h('a', { className: 'dtr-ms-row-title', href: ms.webUrl || '#', target: '_blank', rel: 'noreferrer' }, ms.project + ' #' + ms.number + ' ' + ms.title),
                h(PlatformBadge, { platform: ms.platform }),
                h('span', { className: 'dtr-lbadge muted' }, ms.state === 'open' ? t('milestones.open') : t('issues.closed')),
                ms.overdue ? h('span', { className: 'dtr-lbadge dirty' }, t('review.overdue')) : null,
                ms.dueOn ? h('span', { className: 'dtr-link-branch' }, t('milestones.due.short') + ' ' + String(ms.dueOn).slice(0, 10)) : null),
              h('div', { className: 'dtr-bar', role: 'progressbar', 'aria-valuenow': pct }, h('span', { style: { width: pct + '%' } })),
              h('div', { className: 'dtr-ms-row-meta' }, (ms.closedIssues === null ? '?' : ms.closedIssues) + '/' + (ms.total === null ? '?' : ms.total) + ' · ' + (ms.percent === null ? '?' : ms.percent + '%')))
          })))
    )
  }

  /* ---- Weekly / standup digest (#34): read-only Markdown preview + copy ---- */

  function WeeklyDigestView(props) {
    var tick = props.tick
    var daysHook = React.useState(7)
    var days = daysHook[0]
    var setDays = daysHook[1]
    var dataHook = React.useState(null)
    var data = dataHook[0]
    var setData = dataHook[1]
    var loadingHook = React.useState(false)
    var loading = loadingHook[0]
    var setLoading = loadingHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var noticeHook = React.useState('')
    var notice = noticeHook[0]
    var setNotice = noticeHook[1]
    var seqRef = React.useRef(0)

    var load = React.useCallback(function () {
      var seq = ++seqRef.current
      setLoading(true)
      setError(null)
      api('digest?days=' + days)
        .then(function (value) { if (seq !== seqRef.current) return; setData(value); setLoading(false) })
        .catch(function (err) { if (seq !== seqRef.current) return; setError(err); setLoading(false) })
    }, [days])

    React.useEffect(function () { load() }, [tick, load])

    function copy() {
      if (!data) return
      copyLocalPath(data.markdown || dataDigestMarkdown(data)).then(function (ok) {
        setNotice(ok ? t('digest.copied') : t('digest.copyFailed'))
      })
    }

    function dataDigestMarkdown(value) {
      var v = value || {}
      var lines = ['# 周报 / 站会摘要 (' + v.since + ' → ' + v.until + ', ' + v.days + ' 天)', '']
      var labels = { merged: '已合并 PR', closedIssues: '已关闭 issue', openedPullRequests: '新建 PR', openedIssues: '新建 issue' }
      var counts = v.counts || {}
      ;['merged', 'closedIssues', 'openedPullRequests', 'openedIssues'].forEach(function (key) {
        lines.push('## ' + labels[key] + ' (' + (counts[key] || 0) + ')')
        var list = (v.sections && v.sections[key]) || []
        if (!list.length) lines.push('- （无）')
        list.forEach(function (item) {
          var label = item.kind === 'pr' ? '!' + item.number : '#' + item.number
          lines.push('- ' + (item.platform ? item.platform + ':' : '') + (item.project || '?') + ' ' + label + ' ' + item.title + (item.url ? ' · ' + item.url : ''))
        })
        lines.push('')
      })
      return lines.join('\n')
    }

    var markdown = data ? (data.markdown || dataDigestMarkdown(data)) : ''
    return h('div', { className: 'dtr-card dtr-main dtr-digest', style: { marginBottom: '12px' } },
      h('div', { className: 'dtr-lsec-head' }, h('h3', null, t('digest.title'))),
      h('div', { className: 'dtr-toolbar' },
        h(Segmented, { options: [{ value: 7, label: '7 ' + t('digest.days') }, { value: 14, label: '14 ' + t('digest.days') }, { value: 30, label: '30 ' + t('digest.days') }], onChange: function (v) { setDays(Number(v)) } }),
        h('span', { className: 'grow' }),
        h('button', { type: 'button', className: 'dtr-btn', onClick: load, disabled: loading }, h(Glyph, { name: 'refresh' }), t('refresh')),
        h('button', { type: 'button', className: 'dtr-btn', onClick: copy, disabled: !data }, t('digest.copy'))),
      h('p', { className: 'dtr-lzero' }, t('digest.readonly')),
      error ? h(ErrorBanner, { error: error }) : null,
      loading && !data ? h(Empty, { loading: true }, t('digest.loading')) : null,
      data ? h('div', null,
        data.errors && data.errors.length ? h('div', { className: 'dtr-note', role: 'status' }, data.errors.map(function (e) { return (e.platform || '') + ' ' + (e.section || '') + ': ' + (e.code || 'error') + ' — ' + (e.message || '') }).join('; ')) : null,
        h('textarea', { className: 'dtr-textarea dtr-digest-md', readOnly: true, 'aria-label': t('digest.preview'), value: markdown, rows: Math.min(24, Math.max(8, markdown.split('\n').length + 1)) }),
        notice ? h('p', { className: 'dtr-lzero', role: 'status' }, notice) : null
      ) : null)
  }

  /* ---- Local repository preferences (#35): pin / group / ignore. Local stateDir only. ---- */

  function LocalPrefControls(props) {
    var repo = props.repo
    var pref = props.pref || { pinned: false, group: '', ignored: false }
    var onSaved = props.onSaved
    var busyHook = React.useState(false)
    var busy = busyHook[0]
    var setBusy = busyHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var groupHook = React.useState(pref.group || '')
    var group = groupHook[0]
    var setGroup = groupHook[1]

    React.useEffect(function () { setGroup(pref.group || '') }, [repo && repo.dir])

    function save(patch) {
      setBusy(true)
      setError(null)
      api('local/prefs', { method: 'POST', body: Object.assign({ dir: repo.dir }, patch) })
        .then(function (value) { setBusy(false); if (onSaved) onSaved(value) })
        .catch(function (err) { setBusy(false); setError(err) })
    }

    return h('div', { className: 'dtr-prefs' },
      h('div', { className: 'dtr-prefs-row' },
        h('button', { type: 'button', className: 'dtr-btn' + (pref.pinned ? ' primary' : ''), disabled: busy, onClick: function () { save({ pinned: !pref.pinned }) }, 'aria-pressed': !!pref.pinned }, h(Glyph, { name: 'push', size: 12 }), pref.pinned ? t('local.prefs.unpin') : t('local.prefs.pin')),
        h('button', { type: 'button', className: 'dtr-btn' + (pref.ignored ? ' primary' : ''), disabled: busy, onClick: function () { save({ ignored: !pref.ignored }) }, 'aria-pressed': !!pref.ignored }, pref.ignored ? t('local.prefs.unignore') : t('local.prefs.ignore')),
        h('input', { className: 'dtr-input dtr-prefs-group', placeholder: t('local.prefs.group'), 'aria-label': t('local.prefs.group'), value: group, onChange: function (e) { setGroup(fieldValue(e)) }, maxLength: 40 }),
        h('button', { type: 'button', className: 'dtr-btn', disabled: busy, onClick: function () { save({ group: group }) } }, t('save'))),
      error ? h(ErrorBanner, { error: error }) : null)
  }

  /** Sort visible repos: pinned first, then original order (pinned only affects the list). */
  function sortVisibleRepos(repos, prefs) {
    var p = prefs || {}
    return (repos || []).slice().sort(function (a, b) {
      var pa = p[a.dir] && p[a.dir].pinned ? 1 : 0
      var pb = p[b.dir] && p[b.dir].pinned ? 1 : 0
      return pb - pa
    })
  }

  /* ---- DSH Settings page: tokens (via credentials service) + governance policy (via configEditor) ---- */

  var REPO_PART_RE = /^[\p{L}\p{N}_.-]{1,100}$/u
  var HOST_RE = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i
  var PLATFORM_LABEL = { github: 'GitHub', gitee: 'Gitee' }

  function settingsList(text) {
    return String(text || '')
      .split(/[\n,]+/)
      .map(function (line) { return line.trim() })
      .filter(function (line) { return line.length > 0 })
  }

  function settingsFormOf(data) {
    var values = data.values || {}
    var github = values.github || {}
    var gitee = values.gitee || {}
    return {
      writeEnabled: values.writeEnabled === true,
      agentWrites: values.agentWrites === true,
      dryRun: values.dryRun === true,
      allowRepos: (values.allowRepos || []).join('\n'),
      allowHosts: (values.allowHosts || []).join('\n'),
      localRoots: (values.localRoots || []).join('\n'),
      localAttentionBehind: values.localAttentionBehind === true,
      localAttentionNoUpstream: values.localAttentionNoUpstream === true,
      localAttentionStaleDays: String(values.localAttentionStaleDays || 0),
      ticketsEnabled: values.ticketsEnabled === true,
      ticketAutoPr: values.ticketAutoPr === true,
      ticketAutoRun: values.ticketAutoRun === true,
      ticketCleanup: values.ticketCleanup === true,
      ticketVerifyCommand: values.ticketVerifyCommand || '',
      ticketVerifyTimeoutSec: String(values.ticketVerifyTimeoutSec || 600),
      ticketLabels: (values.ticketLabels || []).join(', '),
      ticketMentions: (values.ticketMentions || []).join(', '),
      ticketRepos: (values.ticketRepos || []).join('\n'),
      ticketPreset: values.ticketPreset || 'standard',
      ticketTimeoutSec: String(values.ticketTimeoutSec || 1200),
      github: { enabled: github.enabled !== false, tokenRef: github.tokenRef || '', apiBase: github.apiBase || '', ghCommand: github.ghCommand || '' },
      gitee: { enabled: gitee.enabled !== false, tokenRef: gitee.tokenRef || '', apiBase: gitee.apiBase || '' }
    }
  }

  function sourceLabel(source) {
    var key = 'settings.token.source.' + String(source || 'unknown')
    var label = t(key)
    return label === key ? t('settings.token.source.unknown') : label
  }

  function TrackerSettingsSection(props) {
    var dataHook = React.useState(null)
    var data = dataHook[0]
    var setData = dataHook[1]
    var formHook = React.useState(null)
    var form = formHook[0]
    var setForm = formHook[1]
    var loadingHook = React.useState(true)
    var loading = loadingHook[0]
    var setLoading = loadingHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var savingHook = React.useState('')
    var saving = savingHook[0]
    var setSaving = savingHook[1]
    var messageHook = React.useState(null)
    var message = messageHook[0]
    var setMessage = messageHook[1]
    var tokenHook = React.useState({ github: '', gitee: '' })
    var tokenDraft = tokenHook[0]
    var setTokenDraft = tokenHook[1]
    var advancedHook = React.useState(false)
    var advanced = advancedHook[0]
    var setAdvanced = advancedHook[1]

    var load = React.useCallback(function () {
      setLoading(true)
      setError(null)
      api('settings')
        .then(function (value) { setData(value); setForm(settingsFormOf(value)); setLoading(false) })
        .catch(function (err) { setError(err); setLoading(false) })
    }, [])
    React.useEffect(function () { load() }, [load])

    function patchForm(updater) { setForm(function (prev) { return Object.assign({}, prev, updater(prev)) }) }
    function patchPlatform(platform, patch) { patchForm(function (prev) { var next = Object.assign({}, prev[platform], patch); var out = {}; out[platform] = next; return out }) }

    function savePolicy() {
      if (!form || !data) return
      var repos = settingsList(form.allowRepos)
      for (var i = 0; i < repos.length; i++) {
        var parts = repos[i].split('/')
        if (parts.length !== 2 || !parts.every(function (s) { return REPO_PART_RE.test(s) && s !== '.' && s !== '..' })) { setMessage({ kind: 'err', text: t('settings.validation.repos') }); return }
      }
      var hosts = settingsList(form.allowHosts).map(function (h) { return h.toLowerCase() })
      var roots = settingsList(form.localRoots)
      for (var j = 0; j < hosts.length; j++) {
        if (hosts[j].indexOf('://') >= 0 || !HOST_RE.test(hosts[j])) { setMessage({ kind: 'err', text: t('settings.validation.hosts') }); return }
      }
      var payload = {
        writeEnabled: form.writeEnabled === true,
        agentWrites: form.agentWrites === true,
        dryRun: form.dryRun === true,
        allowRepos: repos,
        allowHosts: hosts,
        localRoots: roots,
        localAttentionBehind: form.localAttentionBehind === true,
        localAttentionNoUpstream: form.localAttentionNoUpstream === true,
        localAttentionStaleDays: Number(form.localAttentionStaleDays || 0),
        ticketsEnabled: form.ticketsEnabled === true,
        ticketAutoPr: form.ticketAutoPr === true,
        ticketAutoRun: form.ticketAutoRun === true,
        ticketCleanup: form.ticketCleanup === true,
        ticketVerifyCommand: String(form.ticketVerifyCommand || '').trim(),
        ticketVerifyTimeoutSec: Number(form.ticketVerifyTimeoutSec || 600),
        ticketLabels: settingsList(form.ticketLabels),
        ticketMentions: settingsList(form.ticketMentions),
        ticketRepos: settingsList(form.ticketRepos),
        ticketPreset: String(form.ticketPreset || 'standard').trim(),
        ticketTimeoutSec: Number(form.ticketTimeoutSec || 1200),
        github: { enabled: form.github.enabled !== false, tokenRef: String(form.github.tokenRef || '').trim(), apiBase: String(form.github.apiBase || '').trim() },
        gitee: { enabled: form.gitee.enabled !== false, tokenRef: String(form.gitee.tokenRef || '').trim(), apiBase: String(form.gitee.apiBase || '').trim() }
      }
      if (form.github.ghCommand && String(form.github.ghCommand).trim()) payload.github.ghCommand = String(form.github.ghCommand).trim()
      setSaving('policy')
      setMessage(null)
      api('settings', { method: 'POST', body: payload })
        .then(function (result) {
          setSaving('')
          setMessage({ kind: 'ok', text: t('settings.saved') + (result && result.changed && result.changed.length ? ' ' + t('settings.changed') + result.changed.join(', ') : '') })
          load()
        })
        .catch(function (err) { setSaving(''); setMessage({ kind: 'err', text: t('settings.save.failed') + '：' + err.message }) })
    }

    function saveToken(platform) {
      var value = tokenDraft[platform]
      if (!value || !value.trim()) { setMessage({ kind: 'err', text: t('settings.token.placeholder').replace('{platform}', PLATFORM_LABEL[platform]) }); return }
      var body = { tokens: {} }
      body.tokens[platform] = value.trim()
      setSaving('token-' + platform)
      setMessage(null)
      api('settings', { method: 'POST', body: body })
        .then(function () {
          setSaving('')
          var next = Object.assign({}, tokenDraft); next[platform] = ''; setTokenDraft(next)
          setMessage({ kind: 'ok', text: t('settings.token.updated') })
          load()
        })
        .catch(function (err) { setSaving(''); setMessage({ kind: 'err', text: t('settings.save.failed') + '：' + err.message }) })
    }

    function clearToken(platform) {
      if (typeof window !== 'undefined' && window.confirm && !window.confirm(t('settings.token.clear') + ' ' + PLATFORM_LABEL[platform] + '?')) return
      var body = { clearTokens: [platform] }
      setSaving('token-' + platform)
      setMessage(null)
      api('settings', { method: 'POST', body: body })
        .then(function () { setSaving(''); setMessage({ kind: 'ok', text: t('settings.token.cleared') }); load() })
        .catch(function (err) { setSaving(''); setMessage({ kind: 'err', text: t('settings.save.failed') + '：' + err.message }) })
    }

    if (loading && !data) {
      return h('div', { className: 'dtr-root dtr-set-root' }, h('style', null, CSS), h('div', { className: 'dtr-set-shell' }, h('p', { className: 'dtr-set-sub', role: 'status' }, t('settings.loading'))))
    }
    if (error && !data) {
      return h('div', { className: 'dtr-root dtr-set-root' }, h('style', null, CSS),
        h('div', { className: 'dtr-set-shell' },
          h('div', { className: 'dtr-set-msg err', role: 'alert' }, t('settings.save.failed') + '：' + error.message),
          h('div', { className: 'dtr-set-actions' }, h('button', { type: 'button', className: 'dtr-btn', onClick: load }, t('refresh')))))
    }
    if (!data || !form) return null
    var tokens = data.tokens || {}
    var writableConfig = !!(data.writable && data.writable.config)
    var writableTokens = !!(data.writable && data.writable.tokens)

    function tokenRow(platform) {
      var info = tokens[platform] || {}
      var label = PLATFORM_LABEL[platform]
      var configured = info.configured === true
      var busy = saving === 'token-' + platform
      return h('div', { className: 'dtr-set-row', key: 'token-' + platform },
        h('div', { className: 'dtr-set-row-text' },
          h('div', { className: 'dtr-set-label' }, label + ' ' + t('settings.tokens'), h('span', { className: 'dtr-set-pill ' + (configured ? 'ok' : 'muted') }, configured ? t('settings.token.configured') : t('settings.token.missing'))),
          h('div', { className: 'dtr-set-hint' }, h('span', { className: 'dtr-set-code' }, info.tokenRef || ''), configured ? ' · ' + sourceLabel(info.source) : ''),
          configured && info.masked ? h('div', { className: 'dtr-set-hint' }, h('span', { className: 'dtr-set-code' }, info.masked)) : null,
          h('div', { className: 'dtr-set-hint' }, t('settings.env.hint').replace('{env}', info.envName || ''))),
        h('div', { className: 'dtr-set-token-state' },
          h('div', { className: 'dtr-set-field' },
            h('input', { className: 'dtr-input dtr-set-input', type: 'password', autoComplete: 'off', 'aria-label': label + ' token', disabled: !writableTokens || busy, placeholder: t('settings.token.placeholder').replace('{platform}', label), value: tokenDraft[platform], onChange: function (e) { var next = Object.assign({}, tokenDraft); next[platform] = fieldValue(e); setTokenDraft(next) } })),
          h('div', { className: 'dtr-set-actions' },
            h('button', { type: 'button', className: 'dtr-btn primary', disabled: !writableTokens || busy || !tokenDraft[platform].trim(), onClick: function () { saveToken(platform) } }, busy ? '…' : t('settings.token.save')),
            configured ? h('button', { type: 'button', className: 'dtr-btn danger', disabled: !writableTokens || busy, onClick: function () { clearToken(platform) } }, t('settings.token.clear')) : null)))
    }

    function toggleRow(key, label, hint, checked, onChange) {
      return h('div', { className: 'dtr-set-row', key: key },
        h('div', { className: 'dtr-set-row-text' }, h('div', { className: 'dtr-set-label' }, label), hint ? h('div', { className: 'dtr-set-hint' }, hint) : null),
        h('label', { className: 'dtr-set-toggle' }, h('input', { className: 'dtr-set-check', type: 'checkbox', checked: checked, disabled: !writableConfig || saving !== '', onChange: function (e) { onChange(fieldChecked(e)) } })))
    }

    function platformFields(platform) {
      var p = form[platform]
      var label = PLATFORM_LABEL[platform]
      return h('div', { className: 'dtr-set-card', key: platform },
        h('div', { className: 'dtr-set-grid' },
          h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, label + ' ' + t('settings.tokenRef')),
            h('input', { className: 'dtr-input dtr-set-input', value: p.tokenRef, disabled: !writableConfig || saving !== '', onChange: function (e) { patchPlatform(platform, { tokenRef: fieldValue(e) }) } }),
            h('span', { className: 'dtr-set-hint' }, t('settings.tokenRef.hint').replace('{P}', platform.toUpperCase()).replace('{ENV}', platform === 'github' ? 'GITHUB_TOKEN' : 'GITEE_TOKEN'))),
          h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, label + ' ' + t('settings.apiBase')),
            h('input', { className: 'dtr-input dtr-set-input', value: p.apiBase, placeholder: (data.defaults && data.defaults.apiBase && data.defaults.apiBase[platform]) || '', disabled: !writableConfig || saving !== '', onChange: function (e) { patchPlatform(platform, { apiBase: fieldValue(e) }) } }),
            h('span', { className: 'dtr-set-hint' }, t('settings.apiBase.hint').replace('{url}', (data.defaults && data.defaults.apiBase && data.defaults.apiBase[platform]) || '')))),
        platform === 'github' ? h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ghCommand')),
          h('input', { className: 'dtr-input dtr-set-input', value: p.ghCommand, disabled: !writableConfig || saving !== '', onChange: function (e) { patchPlatform(platform, { ghCommand: fieldValue(e) }) } }),
          h('span', { className: 'dtr-set-hint' }, t('settings.ghCommand.hint'))) : null,
        h('label', { className: 'dtr-set-toggle' }, h('input', { className: 'dtr-set-check', type: 'checkbox', checked: p.enabled !== false, disabled: !writableConfig || saving !== '', onChange: function (e) { patchPlatform(platform, { enabled: fieldChecked(e) }) } }), h('span', null, t('settings.enabled').replace('{platform}', label))))
    }

    return h('div', { className: 'dtr-root dtr-set-root' },
      h('style', null, CSS),
      h('div', { className: 'dtr-set-shell' },
        h('header', { className: 'dtr-set-header' },
          h('div', { className: 'dtr-set-eyebrow' }, 'DSH · dsh-tracker'),
          h('h1', { className: 'dtr-set-title' }, t('settings.title')),
          h('p', { className: 'dtr-set-sub' }, t('settings.sub'))),
        message ? h('div', { className: 'dtr-set-msg ' + (message.kind === 'ok' ? 'ok' : 'err'), role: message.kind === 'ok' ? 'status' : 'alert' }, message.text) : null,
        error ? h('div', { className: 'dtr-set-msg err', role: 'alert' }, error.message) : null,
        !writableConfig ? h('div', { className: 'dtr-set-msg err' }, t('settings.readonly.config')) : null,
        !writableTokens ? h('div', { className: 'dtr-set-msg err' }, t('settings.readonly.tokens')) : null,
        h('section', { className: 'dtr-set-section' },
          h('h2', { className: 'dtr-set-section-title' }, t('settings.tokens')),
          h('p', { className: 'dtr-set-hint' }, t('settings.tokens.hint')),
          h('div', { className: 'dtr-set-card' }, tokenRow('github'), h('div', { className: 'dtr-set-divider' }), tokenRow('gitee'))),
        h('section', { className: 'dtr-set-section' },
          h('h2', { className: 'dtr-set-section-title' }, t('settings.policy')),
          h('p', { className: 'dtr-set-hint' }, t('settings.policy.hint')),
          h('div', { className: 'dtr-set-card' },
            toggleRow('write', t('settings.writeEnabled'), t('settings.writeEnabled.hint'), form.writeEnabled, function (v) { patchForm(function () { return { writeEnabled: v } }) }),
            h('div', { className: 'dtr-set-divider' }),
            toggleRow('agentwrite', t('settings.agentWrites'), t('settings.agentWrites.hint'), form.agentWrites, function (v) { patchForm(function () { return { agentWrites: v } }) }),
            h('div', { className: 'dtr-set-divider' }),
            toggleRow('dry', t('settings.dryRun'), t('settings.dryRun.hint'), form.dryRun, function (v) { patchForm(function () { return { dryRun: v } }) }),
            h('div', { className: 'dtr-set-divider' }),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.allowRepos')),
              h('textarea', { className: 'dtr-input dtr-set-input dtr-set-textarea', rows: 3, placeholder: 'owner/repo', value: form.allowRepos, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { allowRepos: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.allowRepos.hint'))),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.allowHosts')),
              h('textarea', { className: 'dtr-input dtr-set-input dtr-set-textarea', rows: 2, placeholder: 'api.github.com', value: form.allowHosts, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { allowHosts: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.allowHosts.hint'))),
            h('div', { className: 'dtr-set-actions' },
              h('button', { type: 'button', className: 'dtr-btn primary', disabled: !writableConfig || saving !== '', onClick: savePolicy }, saving === 'policy' ? '…' : t('settings.save'))))),
        h('section', { className: 'dtr-set-section' },
          h('h2', { className: 'dtr-set-section-title' }, t('settings.localRoots')),
          h('p', { className: 'dtr-set-hint' }, t('settings.localRoots.hint')),
          h('div', { className: 'dtr-set-card' },
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.localRoots')),
              h('textarea', { className: 'dtr-input dtr-set-input dtr-set-textarea', rows: 3, placeholder: 'D:\\Projects', value: form.localRoots, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { localRoots: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.localRoots.example')))),
          h('div', { className: 'dtr-set-card' },
            h('h3', { className: 'dtr-set-label' }, t('settings.localAttention.title')),
            h('p', { className: 'dtr-set-hint' }, t('settings.localAttention.hint')),
            toggleRow('localAttentionBehind', t('settings.localAttentionBehind'), t('settings.localAttentionBehind.hint'), form.localAttentionBehind, function (v) { patchForm(function () { return { localAttentionBehind: v } }) }),
            toggleRow('localAttentionNoUpstream', t('settings.localAttentionNoUpstream'), t('settings.localAttentionNoUpstream.hint'), form.localAttentionNoUpstream, function (v) { patchForm(function () { return { localAttentionNoUpstream: v } }) }),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.localAttentionStaleDays')),
              h('input', { className: 'dtr-input dtr-set-input', type: 'number', min: 0, max: 3650, value: form.localAttentionStaleDays, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { localAttentionStaleDays: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.localAttentionStaleDays.hint'))),
            h('div', { className: 'dtr-set-actions' }, h('button', { type: 'button', className: 'dtr-btn primary', disabled: !writableConfig || saving !== '', onClick: savePolicy }, saving === 'policy' ? '…' : t('settings.save'))))),
        h('section', { className: 'dtr-set-section' },
          h('h2', { className: 'dtr-set-section-title' }, t('settings.advanced')),
          h('div', { className: 'dtr-set-actions' }, h('button', { type: 'button', className: 'dtr-btn', 'aria-expanded': advanced, onClick: function () { setAdvanced(!advanced) } }, t('settings.advanced') + (advanced ? ' ▴' : ' ▾'))),
          advanced ? h('div', null, platformFields('github'), h('div', { style: { height: '10px' } }), platformFields('gitee')) : null),
        h('section', { className: 'dtr-set-section' },
          h('h2', { className: 'dtr-set-section-title' }, t('tickets.settings.title')),
          h('p', { className: 'dtr-set-hint' }, t('tickets.settings.hint')),
          h('div', { className: 'dtr-set-card' },
            toggleRow('ticketsEnabled', t('settings.ticketsEnabled'), t('settings.ticketsEnabled.hint'), form.ticketsEnabled, function (v) { patchForm(function () { return { ticketsEnabled: v } }) }),
            h('div', { className: 'dtr-set-divider' }),
            toggleRow('ticketAutoPr', t('settings.ticketAutoPr'), t('settings.ticketAutoPr.hint'), form.ticketAutoPr, function (v) { patchForm(function () { return { ticketAutoPr: v } }) }),
            toggleRow('ticketCleanup', t('settings.ticketCleanup'), t('settings.ticketCleanup.hint'), form.ticketCleanup, function (v) { patchForm(function () { return { ticketCleanup: v } }) }),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ticketVerifyCommand')),
              h('input', { className: 'dtr-input dtr-set-input', value: form.ticketVerifyCommand, disabled: !writableConfig || saving !== '', placeholder: 'pnpm run check', onChange: function (e) { patchForm(function () { return { ticketVerifyCommand: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketVerifyCommand.hint'))),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ticketVerifyTimeoutSec')),
              h('input', { className: 'dtr-input dtr-set-input', type: 'number', min: 10, max: 3600, value: form.ticketVerifyTimeoutSec, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { ticketVerifyTimeoutSec: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketVerifyTimeoutSec.hint'))),
            h('div', { className: 'dtr-set-divider' }),
            toggleRow('ticketAutoRun', t('settings.ticketAutoRun'), t('settings.ticketAutoRun.hint'), form.ticketAutoRun, function (v) { patchForm(function () { return { ticketAutoRun: v } }) }),
            h('div', { className: 'dtr-set-divider' }),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ticketLabels')),
              h('input', { className: 'dtr-input dtr-set-input', value: form.ticketLabels, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { ticketLabels: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketLabels.hint'))),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ticketMentions')),
              h('input', { className: 'dtr-input dtr-set-input', value: form.ticketMentions, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { ticketMentions: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketMentions.hint'))),
            h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ticketRepos')),
              h('textarea', { className: 'dtr-input dtr-set-input dtr-set-textarea', rows: 2, placeholder: 'owner/repo', value: form.ticketRepos, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { ticketRepos: fieldValue(e) } }) } }),
              h('span', { className: 'dtr-set-hint' }, t('settings.ticketRepos.hint'))),
            h('div', { className: 'dtr-set-grid' },
              h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ticketPreset')),
                h('input', { className: 'dtr-input dtr-set-input', value: form.ticketPreset, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { ticketPreset: fieldValue(e) } }) } }),
                h('span', { className: 'dtr-set-hint' }, t('settings.ticketPreset.hint'))),
              h('label', { className: 'dtr-set-field' }, h('span', { className: 'dtr-set-label' }, t('settings.ticketTimeoutSec')),
                h('input', { className: 'dtr-input dtr-set-input', type: 'number', min: 30, max: 3600, value: form.ticketTimeoutSec, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { ticketTimeoutSec: fieldValue(e) } }) } }),
                h('span', { className: 'dtr-set-hint' }, t('settings.ticketTimeoutSec.hint')))),
            h('div', { className: 'dtr-set-actions' },
              h('button', { type: 'button', className: 'dtr-btn primary', disabled: !writableConfig || saving !== '', onClick: savePolicy }, saving === 'policy' ? '…' : t('settings.save'))))),
        h('section', { className: 'dtr-set-section' },
          h('h2', { className: 'dtr-set-section-title' }, t('settings.more')),
          h('p', { className: 'dtr-set-hint' }, t('settings.more.body')))))
  }

  window.__ModuleLoader__.load({ id: PACKAGE, factory: factory })
})()

