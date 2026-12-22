/**
 * 项目看板 — browser half. Registers one sidebar entry, one keyed main page and the DSH Settings section.
 * Talks only to this package's owner-authenticated Host routes under /api/dsh-project-hub.
 * Delivered through the DSH client module loader; the only runtime import is react.
 */
(function () {
  'use strict'

  var React = null
  var h = null

  var PACKAGE = 'dsh-project-hub'
  var PANEL_ID = 'dsh-project-hub'
  var NS = 'dshProjectHub'
  var API_BASE = 'api/dsh-project-hub/'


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
    'entry.label': '项目看板',
    'page.title': '项目看板',
    'page.subtitle': 'GitHub · Gitee 的 Issue、Milestone 与 PR，一处查看',
    'refresh': '刷新',
    'loading': '读取中…',
    'empty': '暂无内容',
    'projects': '仓库',
    'projects.all': '全部平台',
    'projects.search': '筛选仓库…',
    'projects.empty': '没有可见的仓库',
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
    'pulls.merge': '合并',
    'pulls.merge.method': '合并方式',
    'pulls.merge.confirm': '确认合并这个 PR？',
    'pulls.close': '关闭',
    'pulls.reopen': '重新打开',
    'pulls.merged': '已合并',
    'pulls.no.diff': '没有变更内容',
    'pulls.too.big': '变更较大，已截断显示',
    'write.disabled': '写操作已关闭：在 DSH 设置 →「项目看板」里打开 writeEnabled 后生效',
    'write.not.allowed': '只读此仓库：它不在 allowRepos 写白名单中（可在 设置 →「项目看板」里添加）',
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
    'settings.nav': '项目看板',
    'settings.title': '项目看板设置',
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
    'settings.dryRun': 'dry-run：只预览、不写入（dryRun）',
    'settings.dryRun.hint': '开启后所有写操作只返回计划与审计记录，不会发往 GitHub / Gitee。',
    'settings.allowRepos': '可写仓库白名单（allowRepos）',
    'settings.allowRepos.hint': '每行一个 owner/repo；留空表示不限制可写仓库。只影响写，不影响读取。',
    'settings.allowHosts': '额外 API 主机白名单（allowHosts）',
    'settings.allowHosts.hint': '每行一个主机名；仅当 apiBase 指向非 api.github.com / gitee.com 的主机时需要填写。',
    'settings.advanced': '高级：平台与连接',
    'settings.enabled': '启用 {platform} 平台',
    'settings.tokenRef': '凭据引用名（tokenRef）',
    'settings.tokenRef.hint': 'DSH 凭据库 / 环境变量中的键名；默认 PROJECT_HUB_{P}_TOKEN 与 {ENV}。',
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
    'settings.more.body': '还可通过 profile 的 cordis.patch.yml 配置 stateDir（审计与幂等缓存的目录，默认 %LOCALAPPDATA%\\dsh-project-hub，或用环境变量 PROJECT_HUB_STATE_DIR）。令牌不接受明文写入配置文件；旧字段 github.token / gitee.token 会被忽略。界面保存会写回 profile patch，并热重载本插件。',
    'settings.back': '返回项目看板',
  }

  var EN = {
    'entry.label': 'Project board',
    'page.title': 'Project board',
    'page.subtitle': 'Issues, milestones and pull requests across GitHub and Gitee',
    'refresh': 'Refresh',
    'loading': 'Loading…',
    'empty': 'Nothing here yet',
    'projects': 'Repositories',
    'projects.all': 'All platforms',
    'projects.search': 'Filter repositories…',
    'projects.empty': 'No visible repositories',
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
    'pulls.merge': 'Merge',
    'pulls.merge.method': 'Merge method',
    'pulls.merge.confirm': 'Merge this pull request?',
    'pulls.close': 'Close',
    'pulls.reopen': 'Reopen',
    'pulls.merged': 'Merged',
    'pulls.no.diff': 'No changes',
    'pulls.too.big': 'Large change, truncated',
    'write.disabled': 'Writes are off: turn on writeEnabled in DSH Settings → Project board',
    'write.not.allowed': 'Read-only: add this repository to allowRepos in Settings → Project board',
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
    'settings.nav': 'Project board',
    'settings.title': 'Project board settings',
    'settings.sub': 'Manage GitHub and Gitee account tokens, write policy and advanced connections. Tokens are stored in the DSH credential store and never shown again.',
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
    'settings.dryRun': 'dry-run: preview only (dryRun)',
    'settings.dryRun.hint': 'Every write returns a plan and an audit record without calling GitHub or Gitee.',
    'settings.allowRepos': 'Writable repositories allowlist (allowRepos)',
    'settings.allowRepos.hint': 'One owner/repo per line; empty means any repository may be written. Affects writes only.',
    'settings.allowHosts': 'Extra API hosts allowlist (allowHosts)',
    'settings.allowHosts.hint': 'One hostname per line; only needed when apiBase points to a host other than api.github.com / gitee.com.',
    'settings.advanced': 'Advanced: platforms and connections',
    'settings.enabled': 'Enable the {platform} platform',
    'settings.tokenRef': 'Credential reference (tokenRef)',
    'settings.tokenRef.hint': 'Key in the DSH credential store / environment; defaults to PROJECT_HUB_{P}_TOKEN and {ENV}.',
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
    'settings.more.body': 'You can also set stateDir via the profile cordis.patch.yml (audit and idempotency cache directory; defaults to %LOCALAPPDATA%\\dsh-project-hub, or PROJECT_HUB_STATE_DIR). Plaintext tokens are not accepted in config; legacy github.token / gitee.token fields are ignored. Saving here writes the profile patch and hot-reloads this plugin.',
    'settings.back': 'Back to Project board',
  }

  var CSS = `
/* ─────────────────────────────────────────────────────────────
   项目看板 · dsh-project-hub — visual system
   Scoped to .dph-root (hub) and .dph-set-root (DSH Settings).
   All colours resolve from DSH alias tokens so light / dark both hold.
   ───────────────────────────────────────────────────────────── */
.dph-root {
  --dph-bg: var(--dsw-alias-bg-base, #ffffff);
  --dph-surface: var(--dsw-alias-bg-layer-1, #ffffff);
  --dph-well: color-mix(in srgb, var(--dph-text) 4.5%, transparent);
  --dph-well-strong: color-mix(in srgb, var(--dph-text) 8%, transparent);
  --dph-line: var(--dsw-alias-border-l2, rgba(20, 30, 50, 0.1));
  --dph-line-soft: var(--dsw-alias-border-l1, rgba(20, 30, 50, 0.05));
  --dph-line-strong: var(--dsw-alias-border-l3, rgba(20, 30, 50, 0.15));
  --dph-text: var(--dsw-alias-label-primary, #0f1115);
  --dph-text-2: var(--dsw-alias-label-secondary, #5d6675);
  --dph-text-3: var(--dsw-alias-label-tertiary, #81858c);
  --dph-accent: var(--dsw-alias-state-business-primary, #4176e6);
  --dph-accent-soft: color-mix(in srgb, var(--dph-accent) 9%, transparent);
  --dph-accent-line: color-mix(in srgb, var(--dph-accent) 34%, transparent);
  --dph-ok: var(--dsw-alias-state-success-primary, #22c55e);
  --dph-warn: var(--dsw-alias-state-warn-primary, #f59e0b);
  --dph-err: var(--dsw-alias-state-error-primary, #ec1313);
  --dph-idle: var(--dsw-alias-state-idle-primary, #adb2b8);
  --dph-merged: #8a63d2;
  --dph-ok-ink: color-mix(in srgb, var(--dph-ok) 56%, var(--dph-text));
  --dph-warn-ink: color-mix(in srgb, var(--dph-warn) 58%, var(--dph-text));
  --dph-err-ink: color-mix(in srgb, var(--dph-err) 58%, var(--dph-text));
  --dph-merged-ink: color-mix(in srgb, var(--dph-merged) 62%, var(--dph-text));
  --dph-primary-fill: var(--dsw-alias-button-primary-fill, #0f1115);
  --dph-primary-hover: var(--dsw-alias-button-primary-hover, #43454a);
  --dph-on-primary: var(--dsw-alias-label-primary-inverted, #ffffff);
  --dph-hover: var(--dsw-alias-interactive-bg-hover, rgba(38, 49, 72, 0.06));
  --dph-tab-active: color-mix(in srgb, var(--dph-surface) 86%, var(--dph-text));
  --dph-mono: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
  --dph-font: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei UI', 'Microsoft YaHei', sans-serif);
  --dph-radius-card: 16px;
  --dph-radius: 12px;
  --dph-shadow-sm: 0 1px 2px rgba(15, 17, 21, 0.04), 0 2px 8px -4px rgba(15, 17, 21, 0.06);
  --dph-shadow-md: 0 1px 2px rgba(15, 17, 21, 0.04), 0 18px 40px -24px rgba(15, 17, 21, 0.22);
  position: relative;
  height: 100%;
  overflow: auto;
  box-sizing: border-box;
  padding: 0;
  background:
    radial-gradient(1100px 420px at 12% -10%, color-mix(in srgb, var(--dph-accent) 9%, transparent), transparent 72%),
    radial-gradient(900px 380px at 94% -14%, color-mix(in srgb, var(--dph-accent) 6%, transparent), transparent 70%),
    var(--dph-bg);
  color: var(--dph-text);
  font-family: var(--dph-font);
  font-size: 13px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
.dph-root *, .dph-root *::before, .dph-root *::after { box-sizing: border-box; }
.dph-root button, .dph-root input, .dph-root select, .dph-root textarea { font-family: inherit; }
.dph-root button { -webkit-tap-highlight-color: transparent; }
.dph-root a { color: var(--dph-accent); text-decoration: none; }
.dph-root a:hover { text-decoration: underline; }
.dph-root :focus-visible { outline: 2px solid var(--dph-accent); outline-offset: 2px; }
.dph-root ::selection { background: color-mix(in srgb, var(--dph-accent) 24%, transparent); }
.dph-root ::-webkit-scrollbar { width: 10px; height: 10px; }
.dph-root ::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--dph-text) 16%, transparent); border-radius: 99px; border: 3px solid transparent; background-clip: content-box; }
.dph-root ::-webkit-scrollbar-track { background: transparent; }

/* ── Shell ─────────────────────────────────────────────────── */
.dph-shell { width: 100%; max-width: 1300px; margin: 0 auto; padding: 28px 32px 52px; }

/* ── Header ────────────────────────────────────────────────── */
.dph-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 16px; }
.dph-heading { display: flex; align-items: center; gap: 14px; min-width: 0; }
.dph-brand {
  flex: none; width: 46px; height: 46px; border-radius: 14px; display: grid; place-items: center;
  color: var(--dph-accent);
  background: linear-gradient(155deg, color-mix(in srgb, var(--dph-accent) 16%, var(--dph-surface)), color-mix(in srgb, var(--dph-accent) 5%, var(--dph-surface)));
  border: 1px solid color-mix(in srgb, var(--dph-accent) 22%, var(--dph-line));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), var(--dph-shadow-sm);
}
.dph-eyebrow { font-size: 10.5px; font-weight: 650; letter-spacing: 0.11em; text-transform: uppercase; color: var(--dph-text-3); margin: 0 0 3px; }
.dph-title { font-size: 28px; line-height: 1.16; font-weight: 700; letter-spacing: -0.025em; margin: 0; color: var(--dph-text); }
.dph-subtitle { color: var(--dph-text-2); font-size: 13px; line-height: 1.5; margin-top: 4px; }
.dph-header-actions { display: flex; align-items: center; gap: 8px; flex: none; padding-top: 4px; }

/* ── Buttons ───────────────────────────────────────────────── */
.dph-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 13px;
  border-radius: 10px; border: 1px solid var(--dph-line); background: var(--dph-surface); color: var(--dph-text);
  font-size: 12.5px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer;
  box-shadow: var(--dph-shadow-sm);
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
}
.dph-btn:hover { background: color-mix(in srgb, var(--dph-text) 4%, var(--dph-surface)); border-color: var(--dph-line-strong); }
.dph-btn:active { transform: translateY(0.5px); }
.dph-btn.primary { background: var(--dph-primary-fill); border-color: var(--dph-primary-fill); color: var(--dph-on-primary); font-weight: 600; box-shadow: 0 1px 2px rgba(15, 17, 21, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.08); }
.dph-btn.primary:hover { background: var(--dph-primary-hover); border-color: var(--dph-primary-hover); color: var(--dph-on-primary); }
.dph-btn.danger { color: var(--dph-err-ink); border-color: color-mix(in srgb, var(--dph-err) 30%, var(--dph-line)); background: transparent; box-shadow: none; }
.dph-btn.danger:hover { background: color-mix(in srgb, var(--dph-err) 9%, transparent); border-color: color-mix(in srgb, var(--dph-err) 46%, var(--dph-line)); color: var(--dph-err-ink); }
.dph-btn:disabled, .dph-btn:disabled:hover { opacity: 0.42; cursor: default; background: var(--dph-surface); border-color: var(--dph-line); color: var(--dph-text); box-shadow: none; transform: none; }
.dph-btn.primary:disabled, .dph-btn.primary:disabled:hover { background: var(--dph-primary-fill); border-color: var(--dph-primary-fill); color: var(--dph-on-primary); }
.dph-btn.danger:disabled { background: transparent; color: var(--dph-err-ink); border-color: color-mix(in srgb, var(--dph-err) 30%, var(--dph-line)); }
.dph-btn .dph-glyph { flex: none; }
.dph-glyph { display: inline-block; vertical-align: -2px; flex: none; }

/* ── Status chips ──────────────────────────────────────────── */
.dph-status { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 16px; }
.dph-chip {
  display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 999px;
  border: 1px solid var(--dph-line); background: color-mix(in srgb, var(--dph-surface) 72%, transparent);
  font-size: 11.5px; font-weight: 500; color: var(--dph-text-2); white-space: nowrap;
  backdrop-filter: blur(6px);
}
.dph-chip .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dph-idle); flex: none; }
.dph-chip.ok .dot { background: var(--dph-ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dph-ok) 16%, transparent); }
.dph-chip.bad .dot { background: var(--dph-err); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dph-err) 16%, transparent); }
.dph-chip.warn .dot { background: var(--dph-warn); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dph-warn) 16%, transparent); }
.dph-chip.ok { color: color-mix(in srgb, var(--dph-ok) 42%, var(--dph-text)); }
.dph-chip.bad { color: var(--dph-err-ink); }

/* ── Layout / cards ────────────────────────────────────────── */
.dph-grid { display: grid; grid-template-columns: 288px minmax(0, 1fr); gap: 20px; align-items: start; }
.dph-card {
  background: var(--dph-surface); border: 1px solid var(--dph-line); border-radius: var(--dph-radius-card);
  padding: 16px; min-width: 0; box-shadow: var(--dph-shadow-md);
}
.dph-card > h3 { margin: 2px 2px 11px; font-size: 11.5px; font-weight: 650; letter-spacing: 0.07em; text-transform: uppercase; color: var(--dph-text-3); }
.dph-root h3 { font-size: 12px; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dph-text-3); margin: 22px 0 10px; }
.dph-root .dph-form > h3 { font-size: 13px; letter-spacing: -0.005em; text-transform: none; color: var(--dph-text); margin: 0 0 12px; }
.dph-root .dph-ms-head h3 { margin: 0; }
.dph-main { padding: 20px 22px 22px; }

/* ── Repositories sidebar ──────────────────────────────────── */
.dph-repo {
  position: relative; display: block; width: 100%; text-align: left; border: 1px solid transparent; background: transparent;
  color: var(--dph-text); padding: 9px 11px; border-radius: 12px; cursor: pointer; margin-bottom: 2px;
  transition: background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
}
.dph-repo:hover { background: var(--dph-hover); }
.dph-repo.active {
  background: var(--dph-accent-soft); border-color: var(--dph-accent-line);
  box-shadow: inset 2px 0 0 var(--dph-accent);
}
.dph-repo .name { font-weight: 600; font-size: 13px; line-height: 1.4; overflow-wrap: anywhere; }
.dph-repo.active .name { color: var(--dph-text); }
.dph-repo .meta { font-size: 11.5px; color: var(--dph-text-3); margin-top: 4px; display: flex; align-items: center; flex-wrap: wrap; gap: 5px 6px; }

/* ── Badges ────────────────────────────────────────────────── */
.dph-badge {
  display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 550; padding: 0 7px; height: 19px; line-height: 1;
  border-radius: 6px; background: var(--dph-well); color: var(--dph-text-2); margin-left: 6px; vertical-align: middle; letter-spacing: 0.005em;
}
.dph-badge.github, .dph-badge.gitee { background: var(--dph-well); color: var(--dph-text-2); font-weight: 550; }
.dph-badge.github::before, .dph-badge.gitee::before { content: ''; width: 6px; height: 6px; border-radius: 50%; flex: none; background: var(--dph-text-2); }
.dph-badge.gitee::before { background: var(--dph-err); }
.dph-badge.open { background: color-mix(in srgb, var(--dph-ok) 13%, transparent); color: var(--dph-ok-ink); }
.dph-badge.closed { background: var(--dph-well); color: var(--dph-text-2); }
.dph-badge.merged { background: color-mix(in srgb, var(--dph-merged) 15%, transparent); color: var(--dph-merged-ink); }
.dph-repo .dph-badge { margin-left: 2px; }
.dph-repo .meta .dph-badge { margin-left: 0; }

/* ── Tabs (segmented) ──────────────────────────────────────── */
.dph-tabs {
  display: inline-flex; align-items: center; gap: 2px; padding: 3px; border-radius: 12px;
  border: 1px solid var(--dph-line); background: color-mix(in srgb, var(--dph-text) 4.5%, transparent);
  margin-bottom: 12px; max-width: 100%; overflow-x: auto;
}
.dph-tab {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 14px; border: 0; border-radius: 9px;
  background: transparent; color: var(--dph-text-2); font-size: 12.5px; font-weight: 500; white-space: nowrap; cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
}
.dph-tab:hover { color: var(--dph-text); }
.dph-tab.active {
  background: var(--dph-tab-active); color: var(--dph-text); font-weight: 600;
  box-shadow: 0 1px 2px rgba(15, 17, 21, 0.12), 0 0 0 1px var(--dph-line-soft);
}
.dph-tab .dph-glyph { opacity: 0.75; }
.dph-tab.active .dph-glyph { color: var(--dph-accent); opacity: 1; }

/* ── Toolbar ───────────────────────────────────────────────── */
.dph-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.dph-toolbar .grow { flex: 1 1 auto; }
.dph-toolbar .dph-tabs { margin-bottom: 0; }
.dph-toolbar .dph-input { width: 236px; max-width: 100%; height: 32px; flex: 0 1 236px; }

/* ── Inputs ────────────────────────────────────────────────── */
.dph-input, .dph-select, .dph-textarea {
  width: 100%; border: 1px solid var(--dph-line); border-radius: 10px; background: var(--dph-surface);
  color: var(--dph-text); font-size: 13px; padding: 8px 10px; line-height: 1.4;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
}
.dph-input::placeholder, .dph-textarea::placeholder { color: var(--dph-text-3); opacity: 1; }
.dph-input:hover, .dph-select:hover, .dph-textarea:hover { border-color: var(--dph-line-strong); }
.dph-input:focus, .dph-select:focus, .dph-textarea:focus,
.dph-input:focus-visible, .dph-select:focus-visible, .dph-textarea:focus-visible {
  outline: none; border-color: var(--dph-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--dph-accent) 18%, transparent);
  background: var(--dph-surface);
}
.dph-input:disabled, .dph-select:disabled, .dph-textarea:disabled { opacity: 0.55; cursor: not-allowed; }
.dph-textarea { min-height: 104px; resize: vertical; line-height: 1.6; padding: 9px 11px; }
.dph-select { appearance: none; padding-right: 28px; cursor: pointer;
  background-image: linear-gradient(45deg, transparent 50%, var(--dph-text-3) 50%), linear-gradient(135deg, var(--dph-text-3) 50%, transparent 50%);
  background-position: calc(100% - 14px) calc(50% - 2px), calc(100% - 10px) calc(50% - 2px); background-size: 4px 4px, 4px 4px; background-repeat: no-repeat; }
.dph-field { margin-bottom: 13px; }
.dph-field > label { display: block; font-size: 12px; font-weight: 600; color: var(--dph-text-2); margin-bottom: 5px; letter-spacing: 0.005em; }
.dph-field .dph-textarea { min-height: 120px; }

/* ── List / rows ───────────────────────────────────────────── */
.dph-list { display: flex; flex-direction: column; gap: 8px; }
.dph-row {
  display: flex; gap: 12px; align-items: flex-start; padding: 12px 14px; border: 1px solid var(--dph-line); border-radius: 14px;
  background: var(--dph-surface); cursor: pointer; text-align: left; width: 100%; color: inherit; font-size: 13px;
  transition: border-color 0.15s ease, background 0.15s ease, box-shadow 0.15s ease;
}
.dph-row:hover { border-color: var(--dph-accent-line); background: color-mix(in srgb, var(--dph-accent) 3%, var(--dph-surface)); box-shadow: var(--dph-shadow-sm); }
.dph-row:focus-visible { outline-offset: 1px; }
.dph-row::after { content: '›'; align-self: center; flex: none; font-size: 19px; line-height: 1; color: var(--dph-text-3); opacity: 0.6; margin-left: 2px; transition: transform 0.15s ease, color 0.15s ease, opacity 0.15s ease; }
.dph-row:hover::after { color: var(--dph-accent); opacity: 1; transform: translateX(2px); }
.dph-row .num {
  flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 44px; height: 24px; padding: 0 8px;
  border-radius: 8px; border: 1px solid var(--dph-line-soft); background: var(--dph-well); color: var(--dph-text-2);
  font-family: var(--dph-mono); font-size: 11.5px; font-weight: 500; letter-spacing: -0.02em; margin-top: 1px; font-variant-numeric: tabular-nums;
}
.dph-row .title { font-weight: 600; font-size: 14px; line-height: 1.42; letter-spacing: -0.006em; overflow-wrap: anywhere; color: var(--dph-text); }
.dph-row .meta { color: var(--dph-text-3); font-size: 12px; line-height: 1.5; margin-top: 5px; display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.dph-row .meta .dph-tag { color: var(--dph-text-2); background: var(--dph-well); border: 1px solid var(--dph-line-soft); border-radius: 6px; padding: 0 6px; height: 19px; display: inline-flex; align-items: center; font-size: 11px; font-weight: 500; }
.dph-row .meta .dph-count { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; }
.dph-row .meta .dph-count .dph-glyph { opacity: 0.8; }
.dph-state { display: inline-flex; align-items: center; gap: 5px; font-weight: 500; }
.dph-state-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dph-idle); flex: none; }
.dph-state.s-open { color: var(--dph-ok-ink); }
.dph-state.s-open .dph-state-dot { background: var(--dph-ok); }
.dph-state.s-closed .dph-state-dot { background: var(--dph-idle); }
.dph-state.s-merged { color: var(--dph-merged-ink); }
.dph-state.s-merged .dph-state-dot { background: var(--dph-merged); }

/* ── Row metadata details ─────────────────────────────────── */
.dph-repos { display: flex; flex-direction: column; gap: 2px; }
.dph-branch { display: inline-flex; align-items: center; gap: 4px; color: var(--dph-text-3); font-size: 11.5px; }
.dph-branch .dph-glyph { opacity: 0.7; }
.dph-tags { display: inline-flex; flex-wrap: wrap; gap: 4px; }
.dph-time { color: var(--dph-text-3); font-size: 11.5px; font-variant-numeric: tabular-nums; margin-left: auto; }
.dph-milestone { display: inline-flex; align-items: center; gap: 4px; color: var(--dph-text-2); font-size: 12px; }
.dph-milestone .dph-glyph { opacity: 0.7; }
.dph-author { color: var(--dph-text-2); font-size: 12px; font-weight: 500; }
.dph-repo .dph-branch { font-size: 11.5px; }

/* ── Milestone cards ──────────────────────────────────────── */
.dph-ms-card { display: flex; gap: 16px; align-items: flex-start; justify-content: space-between; padding: 16px 18px; border-radius: 16px; box-shadow: var(--dph-shadow-sm); }
.dph-ms-body { flex: 1 1 auto; min-width: 0; }
.dph-ms-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dph-ms-icon { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 9px; background: var(--dph-accent-soft); color: var(--dph-accent); flex: none; }
.dph-ms-title { font-size: 14px; font-weight: 650; letter-spacing: -0.005em; line-height: 1.4; }
.dph-ms-desc { color: var(--dph-text-2); font-size: 12.5px; line-height: 1.55; margin: 6px 0 0 36px; white-space: pre-wrap; }
.dph-ms-meta { margin: 10px 0 8px 36px; gap: 4px 14px; }
.dph-ms-card .dph-bar { margin-left: 36px; }
.dph-ms-meta .dph-due { display: inline-flex; align-items: center; gap: 4px; }
.dph-progress-label { font-variant-numeric: tabular-nums; }

/* ── Empty / loading ───────────────────────────────────────── */
.dph-empty { color: var(--dph-text-3); padding: 30px 12px; text-align: center; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; font-size: 12.5px; }
.dph-empty-icon { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; background: var(--dph-well); color: var(--dph-text-3); }
.dph-empty-text { line-height: 1.5; }
.dph-loading { flex-direction: row; gap: 8px; padding: 22px 12px; }
.dph-spinner { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--dph-well-strong); border-top-color: var(--dph-accent); animation: dph-spin 0.7s linear infinite; flex: none; }
@keyframes dph-spin { to { transform: rotate(360deg); } }

/* ── Banners ───────────────────────────────────────────────── */
.dph-error { background: color-mix(in srgb, var(--dph-err) 8%, transparent); border: 1px solid color-mix(in srgb, var(--dph-err) 28%, transparent); color: var(--dph-err-ink); padding: 10px 12px; border-radius: 12px; margin-bottom: 12px; white-space: pre-wrap; font-size: 12.5px; }
.dph-note { background: color-mix(in srgb, var(--dph-warn) 8%, transparent); border: 1px solid color-mix(in srgb, var(--dph-warn) 26%, transparent); color: var(--dph-warn-ink); padding: 10px 12px; border-radius: 12px; margin-bottom: 12px; font-size: 12.5px; line-height: 1.55; }

/* ── Detail surfaces ───────────────────────────────────────── */
.dph-detail-head { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 10px; }
.dph-detail-head > .dph-btn:first-child {
  background: transparent; border-color: transparent; box-shadow: none; padding: 0 8px 0 4px; margin-left: -4px; color: var(--dph-text-2); font-weight: 500;
}
.dph-detail-head > .dph-btn:first-child:hover { background: var(--dph-hover); color: var(--dph-text); }
.dph-detail-head .dph-badge { margin-left: 0; }
.dph-detail-head .dph-btn + .dph-badge { margin-left: 2px; }
.dph-repo-head { gap: 8px; margin-bottom: 14px; }
.dph-repo-title { font-size: 19px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.3; overflow-wrap: anywhere; }
.dph-repo-head .dph-badge { margin-left: 0; }
.dph-repo-head > a { display: inline-flex; align-items: center; height: 24px; padding: 0 6px; border-radius: 7px; color: var(--dph-text-3); font-size: 12px; }
.dph-repo-head > a:hover { background: var(--dph-hover); color: var(--dph-accent); text-decoration: none; }
.dph-detail-title { font-size: 23px; line-height: 1.32; font-weight: 700; letter-spacing: -0.02em; margin: 6px 0 10px; overflow-wrap: anywhere; color: var(--dph-text); }
.dph-prose { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--dph-well); border: 1px solid var(--dph-line-soft); border-radius: 14px; padding: 15px 17px; max-height: 42vh; overflow: auto; font-size: 13.5px; line-height: 1.72; color: var(--dph-text); }
.dph-kv { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; color: var(--dph-text-2); font-size: 12px; margin: 8px 0 12px; }
.dph-kv .dph-chip { height: 22px; padding: 0 8px; font-size: 11px; background: var(--dph-well); border-color: transparent; }
.dph-comments > h3, .dph-root h3.dph-section-title { font-size: 12px !important; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dph-text-3); margin: 22px 0 10px !important; }
.dph-comment { border: 1px solid var(--dph-line); border-radius: 14px; padding: 11px 14px; margin-bottom: 8px; background: var(--dph-surface); }
.dph-comment .dph-kv { margin: 0 0 5px; gap: 4px 10px; font-size: 11.5px; color: var(--dph-text-3); }
.dph-comment .dph-prose { border: 0; padding: 0; background: transparent; max-height: 40vh; font-size: 13px; line-height: 1.68; }
.dph-pre { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--dph-well); border: 1px solid var(--dph-line); border-radius: 14px; padding: 14px 16px; font-family: var(--dph-mono); font-size: 12px; line-height: 1.6; max-height: 62vh; overflow: auto; margin: 0; }
.dph-bar { height: 6px; border-radius: 999px; background: var(--dph-well-strong); overflow: hidden; margin: 8px 0 4px; }
.dph-bar > span { display: block; height: 100%; border-radius: 999px; background: linear-gradient(90deg, color-mix(in srgb, var(--dph-ok) 72%, var(--dph-accent)), var(--dph-ok)); }

/* ── Forms ─────────────────────────────────────────────────── */
.dph-form {
  border: 1px solid var(--dph-line); border-radius: 16px; padding: 18px 18px 16px; margin-bottom: 14px;
  background: color-mix(in srgb, var(--dph-accent) 3.5%, var(--dph-surface));
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--dph-surface) 70%, transparent);
}
.dph-form > h3 { font-size: 13px !important; font-weight: 650; letter-spacing: -0.005em; margin: 0 0 12px !important; color: var(--dph-text); }
.dph-form .dph-row-actions { margin-top: 14px; padding-top: 13px; border-top: 1px solid var(--dph-line-soft); justify-content: flex-end; }
.dph-form .dph-field:last-of-type { margin-bottom: 0; }
.dph-row-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin: 12px 0; }
.dph-root label { cursor: pointer; }
.dph-root input[type='checkbox'] { accent-color: var(--dph-accent); width: 14px; height: 14px; cursor: pointer; }

/* ── Detail action panels ─────────────────────────────────── */
.dph-detail > .dph-prose { margin-bottom: 14px; }
.dph-detail .dph-row-actions { margin: 10px 0 14px; }
.dph-comment-box { margin-top: 16px; }
.dph-comment-box .dph-row-actions { margin: 0; justify-content: flex-end; }
.dph-action-panel { margin-top: 18px; padding-top: 2px; }
.dph-action-panel.dph-merge-panel .dph-row-actions { padding: 10px 12px; border: 1px solid var(--dph-line); border-radius: 12px; background: var(--dph-well); margin-top: 8px; }
.dph-detail > h3 .dph-glyph, .dph-comments > h3 .dph-glyph { margin-right: 2px; opacity: 0.85; }
.dph-pull-detail .dph-pre { max-height: 40vh; }

/* ── Pager ─────────────────────────────────────────────────── */
.dph-pager { display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: 16px; }
.dph-pageinfo { color: var(--dph-text-2); font-size: 12px; font-variant-numeric: tabular-nums; }
.dph-pager .dph-btn { height: 30px; box-shadow: none; }

/* ── Utilities ─────────────────────────────────────────────── */
.dph-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

/* ─────────────────────────────────────────────────────────────
   DSH Settings section (same tokens, calmer column)
   ───────────────────────────────────────────────────────────── */
.dph-root.dph-set-root { max-width: 840px; margin: 0 auto; height: auto; overflow: visible; }
.dph-set-shell { padding: 4px 2px 36px; }
.dph-set-header { margin-bottom: 18px; }
.dph-set-eyebrow { display: inline-flex; align-items: center; gap: 6px; font-size: 10.5px; font-weight: 650; letter-spacing: 0.11em; text-transform: uppercase; color: var(--dph-text-3); margin-bottom: 6px; }
.dph-set-title { font-size: 25px; line-height: 1.2; font-weight: 700; letter-spacing: -0.025em; margin: 0 0 5px; color: var(--dph-text); }
.dph-set-sub { font-size: 13px; line-height: 1.55; color: var(--dph-text-2); margin: 0; max-width: 640px; }
.dph-set-section { margin-top: 24px; }
.dph-set-section-title { font-size: 12px; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dph-text-3); margin: 0 0 5px; }
.dph-set-section > .dph-set-hint { margin: 0 0 10px; }
.dph-set-card {
  background: var(--dph-surface); border: 1px solid var(--dph-line); border-radius: 16px; padding: 16px 18px;
  box-shadow: var(--dph-shadow-sm); margin-top: 10px;
}
.dph-set-row { display: flex; gap: 18px; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; }
.dph-set-row-text { flex: 1 1 300px; min-width: 0; }
.dph-set-label { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; font-size: 13px; font-weight: 600; line-height: 1.45; color: var(--dph-text); }
.dph-set-hint { font-size: 12px; line-height: 1.6; color: var(--dph-text-2); margin-top: 3px; overflow-wrap: anywhere; }
.dph-set-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-bottom: 4px; }
.dph-set-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.dph-set-field > .dph-set-label { font-size: 12px; font-weight: 600; color: var(--dph-text-2); }
.dph-set-field .dph-hint, .dph-set-field > .dph-set-hint { margin-top: 0; }
.dph-set-card > .dph-set-field { margin-top: 14px; }
.dph-set-card > .dph-set-grid + .dph-set-field { margin-top: 12px; }
.dph-set-token-state { flex: 1 1 280px; max-width: 330px; min-width: 220px; display: flex; flex-direction: column; gap: 8px; }
.dph-set-token-state .dph-set-field { gap: 0; }
.dph-set-token-state .dph-set-actions { margin-top: 0; }
.dph-set-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
.dph-set-divider { height: 1px; background: var(--dph-line); margin: 16px 0; }
.dph-set-toggle { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--dph-text-2); cursor: pointer; margin-top: 12px; }
.dph-set-row > .dph-set-toggle { margin-top: 2px; }
.dph-set-check { width: 16px !important; height: 16px !important; accent-color: var(--dph-accent); cursor: pointer; flex: none; }
.dph-set-msg { font-size: 12.5px; line-height: 1.55; padding: 10px 12px; border-radius: 12px; margin-bottom: 12px; border: 1px solid var(--dph-line); background: var(--dph-well); color: var(--dph-text-2); overflow-wrap: anywhere; }
.dph-set-msg.ok { background: color-mix(in srgb, var(--dph-ok) 9%, transparent); border-color: color-mix(in srgb, var(--dph-ok) 28%, transparent); color: var(--dph-ok-ink); }
.dph-set-msg.err { background: color-mix(in srgb, var(--dph-err) 8%, transparent); border-color: color-mix(in srgb, var(--dph-err) 28%, transparent); color: var(--dph-err-ink); }
.dph-set-pill { display: inline-flex; align-items: center; height: 20px; padding: 0 8px; border-radius: 999px; font-size: 10.5px; font-weight: 600; letter-spacing: 0.02em; background: var(--dph-well); color: var(--dph-text-2); }
.dph-set-pill.ok { background: color-mix(in srgb, var(--dph-ok) 13%, transparent); color: var(--dph-ok-ink); }
.dph-set-pill.muted { background: var(--dph-well); color: var(--dph-text-3); }
.dph-set-code { font-family: var(--dph-mono); font-size: 11.5px; background: var(--dph-well); border: 1px solid var(--dph-line-soft); border-radius: 5px; padding: 1px 5px; color: var(--dph-text-2); overflow-wrap: anywhere; }
.dph-set-textarea { min-height: 72px !important; resize: vertical; font-family: var(--dph-mono); font-size: 12px; line-height: 1.6; }
.dph-set-root .dph-input { min-height: 34px; }
.dph-set-root .dph-input:focus-visible { outline: none; border-color: var(--dph-accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dph-accent) 18%, transparent); }
.dph-set-toggle input[type='checkbox'] { accent-color: var(--dph-accent); }

/* ── Responsive ────────────────────────────────────────────── */
@media (max-width: 980px) {
  .dph-shell { padding: 22px 20px 44px; }
  .dph-grid { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .dph-header { flex-wrap: wrap; }
}
@media (max-width: 640px) {
  .dph-shell { padding: 18px 14px 36px; }
  .dph-header { margin-bottom: 12px; }
  .dph-heading { gap: 10px; }
  .dph-brand { width: 38px; height: 38px; border-radius: 11px; }
  .dph-title { font-size: 23px; }
  .dph-subtitle { font-size: 12.5px; }
  .dph-grid { gap: 12px; }
  .dph-card { padding: 14px; border-radius: 14px; }
  .dph-main { padding: 16px 14px 16px; }
  .dph-detail-title { font-size: 20px; }
  .dph-repo-title { font-size: 17px; }
  .dph-toolbar .dph-input { flex: 1 1 100%; width: 100%; }
  .dph-row { padding: 11px 12px; gap: 10px; }
  .dph-row::after { display: none; }
  .dph-row .num { min-width: 40px; }
  .dph-set-grid { grid-template-columns: minmax(0, 1fr); }
  .dph-set-title { font-size: 22px; }
  .dph-set-token-state { max-width: none; flex-basis: 100%; }
  .dph-form { padding: 14px 13px 13px; }
  .dph-form .dph-row-actions { justify-content: stretch; }
  .dph-form .dph-row-actions .dph-btn { flex: 1 1 auto; }
  .dph-pager { gap: 8px; flex-wrap: wrap; }
}

@media (prefers-reduced-motion: reduce) {
  .dph-root *, .dph-root *::before, .dph-root *::after { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; transition-duration: 0.001ms !important; }
  .dph-spinner { animation: none; border-top-color: var(--dph-accent); }
}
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
    return h('svg', { className: 'dph-glyph', viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' }, kids)
  }

  /** Empty / loading placeholder. Loading gets a spinner; empty gets a quiet icon. */
  function Empty(props) {
    if (props.loading) return h('div', { className: 'dph-empty dph-loading', role: 'status' }, h('span', { className: 'dph-spinner', 'aria-hidden': 'true' }), h('span', { className: 'dph-empty-text' }, props.children))
    return h('div', { className: 'dph-empty' },
      h('span', { className: 'dph-empty-icon', 'aria-hidden': 'true' }, h(Glyph, { name: props.icon || 'inbox', size: 20 })),
      h('span', { className: 'dph-empty-text' }, props.children))
  }

  /** State label with a quiet status dot, tone-driven by the state value. */
  function StateMark(props) {
    return h('span', { className: 'dph-state s-' + String(props.state || 'idle').toLowerCase() }, h('span', { className: 'dph-state-dot', 'aria-hidden': 'true' }), props.children)
  }

  function Badge(props) {
    return h('span', { className: 'dph-badge ' + (props.tone || '') }, props.children)
  }

  function ErrorBanner(props) {
    if (!props.error) return null
    return h('div', { className: 'dph-error', role: 'alert' }, String(props.error.message || props.error))
  }

  function PlatformBadge(props) {
    return h(Badge, { tone: props.platform }, props.platform === 'github' ? 'GitHub' : props.platform === 'gitee' ? 'Gitee' : props.platform)
  }

  /** A tiny segmented filter: [{value,label,active}], onChange(value). */
  function Segmented(props) {
    return h('div', { className: 'dph-tabs', role: 'tablist' },
      props.options.map(function (opt) {
        return h('button', { key: opt.value, type: 'button', role: 'tab', 'aria-selected': opt.active, disabled: props.busy, className: 'dph-tab' + (opt.active ? ' active' : ''), onClick: function () { props.onChange(opt.value) } }, opt.label)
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
    return h('div', { className: 'dph-pager' },
      h('button', { type: 'button', className: 'dph-btn', disabled: props.busy || num <= 1, onClick: function () { props.onPage(num - 1) } }, '← ' + t('page.prev')),
      h('span', { className: 'dph-pageinfo' }, pageLabel(num) + (pg.total !== null && pg.total !== undefined ? ' · ' + pg.total : '')),
      h('button', { type: 'button', className: 'dph-btn', disabled: props.busy || !pg.nextPage, onClick: function () { props.onPage(num + 1) } }, t('page.next') + ' →'))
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
    return h('div', { className: 'dph-comments' },
      h('h3', { style: { fontSize: '13px', margin: '14px 0 8px' } }, h(Glyph, { name: 'comment', size: 14 }), ' ', t('comments') + (typeof props.count === 'number' ? ' (' + props.count + ')' : '')),
      h(ErrorBanner, { error: error }),
      data && data.items.length === 0 ? h(Empty, { icon: 'comment' }, t('comments.empty')) : null,
      data ? data.items.map(function (c) {
        return h('div', { key: c.id, className: 'dph-comment' },
          h('div', { className: 'dph-kv' },
            c.author ? h('span', { style: { fontWeight: 600 } }, c.author.login) : null,
            c.createdAt ? h('span', null, shortTime(c.createdAt)) : null,
            c.path ? h('span', null, c.path) : null,
            c.webUrl ? h('a', { href: c.webUrl, target: '_blank', rel: 'noreferrer', 'aria-label': 'GitHub / Gitee ↗' }, h(Glyph, { name: 'external', size: 13 })) : null),
          h('div', { className: 'dph-prose' }, c.body))
      }) : null,
      data && data.page.nextPage ? h('div', { className: 'dph-row-actions' },
        h('button', { type: 'button', className: 'dph-btn', disabled: busy, onClick: function () { load(data.page.nextPage, true) } }, t('comments.more'))) : null)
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
      return h('div', { className: 'dph-detail dph-issue-detail' },
        h('div', { className: 'dph-detail-head' },
          h('button', { type: 'button', className: 'dph-btn', onClick: function () { setSelected(null); setDetail(null); setEditing(false); setError(null) } }, h(Glyph, { name: 'back' }), t('issues.detail')),
          issue ? h(PlatformBadge, { platform: platform }) : null,
          issue ? h(StateMark, { state: issue.state }, t('issues.state.' + issue.state) || issue.state) : null),
        h(ErrorBanner, { error: error }),
        issue ? h('div', { className: 'dph-detail-title' }, '#' + issue.number + ' ' + issue.title) : h(Empty, { loading: true }, t('loading')),
        issue ? h('div', { className: 'dph-kv' },
          issue.author ? h('span', null, issue.author.login) : null,
          issue.createdAt ? h('span', null, shortTime(issue.createdAt)) : null,
          issue.milestone ? h('span', null, t('issues.milestone.label') + ' ' + issue.milestone.title) : null,
          typeof issue.commentCount === 'number' ? h('span', null, t('comments') + ': ' + issue.commentCount) : null,
          (issue.labels || []).map(function (l, i) { return h('span', { key: i, className: 'dph-chip' }, l.name) }),
          issue.webUrl ? h('a', { href: issue.webUrl, target: '_blank', rel: 'noreferrer', 'aria-label': 'GitHub / Gitee ↗' }, h(Glyph, { name: 'external', size: 14 })) : null) : null,
        issue && issue.body ? h('div', { className: 'dph-prose' }, issue.body) : null,
        props.writeEnabled && issue && !editing ? h('div', { className: 'dph-row-actions' },
          h('button', { type: 'button', className: 'dph-btn', onClick: startEdit, disabled: busy }, t('edit'))) : null,
        editing ? h('div', { className: 'dph-form' },
          h('h3', { style: { margin: '0 0 8px', fontSize: '13px' } }, t('issues.edit')),
          h('div', { className: 'dph-field' }, h('label', null, t('issues.title') + ' *'), h('input', { className: 'dph-input', value: editDraft.title, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { title: fieldValue(e) }) }) } })),
          h('div', { className: 'dph-field' }, h('label', null, t('issues.body')), h('textarea', { className: 'dph-textarea', value: editDraft.body, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { body: fieldValue(e) }) }) } })),
          h('div', { className: 'dph-field' }, h('label', null, t('issues.state.open') + ' / ' + t('issues.state.closed')), h('select', { className: 'dph-select', value: editDraft.state, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { state: fieldValue(e) }) }) } },
            h('option', { value: 'open' }, t('issues.state.open')), issue && issue.rawState === 'progressing' ? h('option', { value: 'progressing' }, t('issues.state.progressing')) : null, h('option', { value: 'closed' }, t('issues.state.closed')))),
          h('div', { className: 'dph-field' }, h('label', null, t('issues.labels')), h('input', { className: 'dph-input', value: editDraft.labels, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { labels: fieldValue(e) }) }) } })),
          h('div', { className: 'dph-field' }, h('label', null, t('issues.assignee')), h('input', { className: 'dph-input', value: editDraft.assignee, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { assignee: fieldValue(e) }) }) } })),
          h('div', { className: 'dph-field' }, h('label', null, t('issues.milestone')), h('input', { className: 'dph-input', value: editDraft.milestone, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { milestone: fieldValue(e) }) }) } })),
          h('div', { className: 'dph-row-actions' },
            h('button', { type: 'button', className: 'dph-btn primary', disabled: busy, onClick: submitEdit }, t('save')),
            h('button', { type: 'button', className: 'dph-btn', onClick: function () { setEditing(false) } }, t('cancel')))) : null,
        h(Comments, { platform: platform, project: path, kind: 'issue', number: selected, caps: caps, count: issue ? issue.commentCount : null, reloadToken: reloadToken }),
        props.writeEnabled ? h('div', { className: 'dph-comment-box' },
          h('div', { className: 'dph-field' }, h('label', null, t('issues.comment')), h('textarea', { className: 'dph-textarea', placeholder: t('issues.comment.placeholder'), value: comment, onChange: function (e) { setComment(fieldValue(e)) } })),
          h('div', { className: 'dph-row-actions' }, h('button', { type: 'button', className: 'dph-btn primary', disabled: busy || !comment.trim(), onClick: submitComment }, t('issues.comment.send')))) : h('div', { className: 'dph-note' }, t('write.disabled')))
    }

    return h('div', null,
      h('div', { className: 'dph-toolbar' },
        h(Segmented, { options: [{ value: 'open', label: t('issues.open'), active: state === 'open' }, { value: 'all', label: t('issues.all'), active: state === 'all' }], onChange: function (v) { setState(v); setPage(1) } }),
        h('input', { className: 'dph-input', style: { maxWidth: '240px' }, placeholder: t('issues.search'), value: search, onChange: function (e) { setSearch(fieldValue(e)) }, onKeyDown: function (e) { if (e.key === 'Enter') { setQuery(search.trim()); setPage(1) } } }),
        h('button', { type: 'button', className: 'dph-btn', disabled: busy, onClick: function () { setQuery(search.trim()); setPage(1) } }, h(Glyph, { name: 'search' }), t('search')),
        h('span', { className: 'grow' }),
        h('button', { type: 'button', className: 'dph-btn', onClick: load, disabled: busy }, h(Glyph, { name: 'refresh' }), t('refresh')),
        props.writeEnabled ? h('button', { type: 'button', className: 'dph-btn primary', onClick: function () { setShowForm(!showForm) } }, h(Glyph, { name: 'plus' }), t('issues.new')) : null),
      h(ErrorBanner, { error: error }),
      showForm && props.writeEnabled ? h('div', { className: 'dph-form' },
        h('div', { className: 'dph-field' }, h('label', null, t('issues.title') + ' *'), h('input', { className: 'dph-input', value: draft.title, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { title: fieldValue(e) }) }) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('issues.body')), h('textarea', { className: 'dph-textarea', value: draft.body, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { body: fieldValue(e) }) }) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('issues.labels')), h('input', { className: 'dph-input', value: draft.labels, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { labels: fieldValue(e) }) }) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('issues.assignee')), h('input', { className: 'dph-input', value: draft.assignee, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { assignee: fieldValue(e) }) }) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('issues.milestone')), h('input', { className: 'dph-input', value: draft.milestone, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { milestone: fieldValue(e) }) }) } })),
        h('div', { className: 'dph-row-actions' },
          h('button', { type: 'button', className: 'dph-btn primary', disabled: busy, onClick: submitCreate }, t('issues.create')),
          h('button', { type: 'button', className: 'dph-btn', onClick: function () { setShowForm(false) } }, t('issues.cancel')))) : null,
      list && list.items.length === 0 ? h(Empty, { icon: 'issue' }, t('issues.empty')) : null,
      list ? h('div', { className: 'dph-list' }, list.items.map(function (item) {
        return h('button', { key: item.id, type: 'button', className: 'dph-row', onClick: function () { openIssue(item) } },
          h('span', { className: 'num' }, '#' + item.number),
          h('span', { style: { flex: '1 1 auto', minWidth: 0 } },
            h('div', { className: 'title' }, item.title),
            h('div', { className: 'meta' },
              h(StateMark, { state: item.state }, stateLabel(item.state)),
              item.author ? h('span', { className: 'dph-author' }, item.author.login) : null,
              item.milestone ? h('span', { className: 'dph-milestone' }, h(Glyph, { name: 'milestone', size: 12 }), item.milestone.title) : null,
              typeof item.commentCount === 'number' ? h('span', { className: 'dph-count' }, h(Glyph, { name: 'comment', size: 12 }), item.commentCount) : null,
              item.labels.length ? h('span', { className: 'dph-tags' }, item.labels.map(function (l, i) { return h('span', { key: i, className: 'dph-tag' }, l.name) })) : null,
              h('span', { className: 'dph-time' }, shortTime(item.updatedAt)))))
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
      h('div', { className: 'dph-toolbar' },
        h(Segmented, { options: [{ value: 'open', label: t('milestones.open'), active: state === 'open' }, { value: 'all', label: t('milestones.all'), active: state === 'all' }], onChange: setState }),
        h('span', { className: 'grow' }),
        h('button', { type: 'button', className: 'dph-btn', onClick: load, disabled: busy }, h(Glyph, { name: 'refresh' }), t('refresh')),
        props.writeEnabled ? h('button', { type: 'button', className: 'dph-btn primary', onClick: function () { setShowForm(!showForm) } }, h(Glyph, { name: 'plus' }), t('milestones.new')) : null),
      h(ErrorBanner, { error: error }),
      showForm && props.writeEnabled ? h('div', { className: 'dph-form' },
        h('div', { className: 'dph-field' }, h('label', null, t('milestones.title') + ' *'), h('input', { className: 'dph-input', value: draft.title, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { title: fieldValue(e) }) }) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('milestones.due') + (platform === 'gitee' ? ' *' : '')), h('input', { className: 'dph-input', type: 'date', value: draft.due, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { due: fieldValue(e) }) }) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('milestones.description')), h('textarea', { className: 'dph-textarea', value: draft.description, onChange: function (e) { setDraft(function (prev) { return Object.assign({}, prev, { description: fieldValue(e) }) }) } })),
        h('div', { className: 'dph-row-actions' },
          h('button', { type: 'button', className: 'dph-btn primary', disabled: busy, onClick: create }, t('milestones.create')),
          h('button', { type: 'button', className: 'dph-btn', onClick: function () { setShowForm(false) } }, t('cancel')))) : null,
      editingId !== null && props.writeEnabled ? h('div', { className: 'dph-form' },
        h('h3', { style: { margin: '0 0 8px', fontSize: '13px' } }, t('milestones.edit')),
        h('div', { className: 'dph-field' }, h('label', null, t('milestones.title') + ' *'), h('input', { className: 'dph-input', value: editDraft.title, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { title: fieldValue(e) }) }) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('milestones.due') + (platform === 'gitee' ? ' *' : '')), h('input', { className: 'dph-input', type: 'date', value: editDraft.due, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { due: fieldValue(e) }) }) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('milestones.description')), h('textarea', { className: 'dph-textarea', value: editDraft.description, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { description: fieldValue(e) }) }) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('milestones.state')), h('select', { className: 'dph-select', value: editDraft.state, onChange: function (e) { setEditDraft(function (prev) { return Object.assign({}, prev, { state: fieldValue(e) }) }) } },
          h('option', { value: 'open' }, t('milestones.open')), h('option', { value: 'closed' }, t('issues.closed')))),
        h('div', { className: 'dph-row-actions' },
          h('button', { type: 'button', className: 'dph-btn primary', disabled: busy, onClick: saveEdit }, t('save')),
          h('button', { type: 'button', className: 'dph-btn', onClick: function () { setEditingId(null) } }, t('cancel')))) : null,
      list && list.length === 0 ? h(Empty, { icon: 'milestone' }, t('milestones.empty')) : null,
      list ? h('div', { className: 'dph-list dph-ms-list' }, list.map(function (ms) {
        var total = (ms.openIssues || 0) + (ms.closedIssues || 0)
        var pct = total > 0 ? Math.round((ms.closedIssues / total) * 100) : 0
        return h('div', { key: ms.id, className: 'dph-card dph-ms-card' },
          h('div', { className: 'dph-ms-body' },
            h('div', { className: 'dph-ms-head' },
              h('div', { className: 'dph-ms-icon', 'aria-hidden': 'true' }, h(Glyph, { name: 'milestone', size: 16 })),
              h('div', { className: 'dph-ms-title' }, ms.title),
              h(StateMark, { state: ms.state }, t('issues.state.' + ms.state) || ms.state)),
            ms.description ? h('div', { className: 'dph-ms-desc' }, ms.description) : null,
            h('div', { className: 'dph-kv dph-ms-meta' },
              ms.dueOn ? h('span', { className: 'dph-due' }, h(Glyph, { name: 'milestone', size: 12 }), t('milestones.due.short') + ' ' + shortTime(ms.dueOn)) : null,
              h('span', { className: 'dph-progress-label' }, t('milestones.progress') + ' ' + (ms.closedIssues || 0) + '/' + total + ' · ' + pct + '%')),
            h('div', { className: 'dph-bar', role: 'progressbar', 'aria-valuenow': pct }, h('span', { style: { width: pct + '%' } }))),
          props.writeEnabled ? h('div', { className: 'dph-row-actions', style: { margin: 0 } },
            h('button', { type: 'button', className: 'dph-btn', disabled: busy, onClick: function () { startEdit(ms) } }, t('edit')),
            h('button', { type: 'button', className: 'dph-btn danger', disabled: busy, onClick: function () { remove(ms) } }, t('milestones.delete'))) : null)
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
    React.useEffect(function () { setSelected(null); setDetail(null); setDiff(null); setShowForm(false); setPage(1); setNotice(null) }, [platform, path])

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
      var canComment = props.writeEnabled && hasCap(caps, 'pulls', 'comment')
      var verdicts = platform === 'gitee' ? [['force', t('pulls.review.force')]] : [['approve', t('pulls.review.approve')], ['request_changes', t('pulls.review.request_changes')], ['comment', t('pulls.review.comment')]]
      return h('div', { className: 'dph-detail dph-pull-detail' },
        h('div', { className: 'dph-detail-head' },
          h('button', { type: 'button', className: 'dph-btn', onClick: function () { setSelected(null); setDetail(null); setDiff(null); setError(null); setNotice(null) } }, h(Glyph, { name: 'back' }), t('pulls.detail')),
          h(PlatformBadge, { platform: platform }),
          pull ? h(StateMark, { state: pull.state }, t('pulls.' + (pull.state === 'open' ? 'open' : pull.state === 'closed' ? 'closed' : 'merged')) || pull.state) : null,
          pull && pull.isDraft ? h(Badge, null, t('pulls.draft')) : null),
        h(ErrorBanner, { error: error }),
        notice ? h('div', { className: 'dph-note' }, notice) : null,
        pull ? h('div', { className: 'dph-detail-title' }, '#' + pull.number + ' ' + pull.title) : h(Empty, { loading: true }, t('loading')),
        pull ? h('div', { className: 'dph-kv' },
          pull.author ? h('span', null, pull.author.login) : null,
          h('span', { className: 'dph-branch' }, h(Glyph, { name: 'branch', size: 13 }), pull.head.ref + ' → ' + pull.base.ref),
          pull.createdAt ? h('span', null, shortTime(pull.createdAt)) : null,
          pull.webUrl ? h('a', { href: pull.webUrl, target: '_blank', rel: 'noreferrer', 'aria-label': 'GitHub / Gitee ↗' }, h(Glyph, { name: 'external', size: 14 })) : null) : null,
        pull && pull.body ? h('div', { className: 'dph-prose' }, pull.body) : null,
        props.writeEnabled && pull && (canClose || canReopen) ? h('div', { className: 'dph-row-actions' },
          canClose ? h('button', { type: 'button', className: 'dph-btn', disabled: busy, onClick: function () { runAction('pull/close', { reopen: false }, t('pulls.close') + ' #' + pull.number + '?') } }, t('pulls.close')) : null,
          canReopen ? h('button', { type: 'button', className: 'dph-btn', disabled: busy, onClick: function () { runAction('pull/close', { reopen: true }, t('pulls.reopen') + ' #' + pull.number + '?') } }, t('pulls.reopen')) : null) : null,
        !props.writeEnabled && pull ? h('div', { className: 'dph-note' }, t('write.disabled')) : null,
        h('h3', null, h(Glyph, { name: 'push', size: 14 }), ' ', t('pulls.diff')),
        diff && diff.error ? h('div', { className: 'dph-error', role: 'alert' }, String(diff.error)) : null,
        diff && diff.truncated ? h('div', { className: 'dph-note' }, t('pulls.diff.truncated')) : null,
        diff ? (diff.patch ? h('pre', { className: 'dph-pre' }, diff.patch) : diff.error ? null : h(Empty, { icon: 'pull' }, t('pulls.no.diff'))) : h(Empty, { loading: true }, t('loading')),
        h(Comments, { platform: platform, project: path, kind: 'pull', number: selected, caps: caps, count: null, reloadToken: reloadToken }),
        canComment ? h('div', { className: 'dph-comment-box' },
          h('div', { className: 'dph-field' }, h('textarea', { className: 'dph-textarea', placeholder: t('pulls.comment.placeholder'), value: comment, onChange: function (e) { setComment(fieldValue(e)) } })),
          h('div', { className: 'dph-row-actions' }, h('button', { type: 'button', className: 'dph-btn', disabled: busy || !comment.trim(), onClick: submitComment }, t('pulls.comment')))) : null,
        canReview ? h('div', { className: 'dph-action-panel' },
          h('h3', null, h(Glyph, { name: 'review', size: 14 }), ' ', t('pulls.review')),
          platform === 'github' ? h('div', { className: 'dph-field' }, h('textarea', { className: 'dph-textarea', placeholder: t('pulls.review.body'), value: reviewBody, onChange: function (e) { setReviewBody(fieldValue(e)) } })) : null,
          h('div', { className: 'dph-row-actions' },
            verdicts.map(function (v) {
              return h('button', { key: v[0], type: 'button', className: 'dph-btn', disabled: busy, onClick: function () { runAction('pull/review', { verdict: v[0], body: platform === 'github' ? reviewBody : '', force: v[0] === 'force' }, null) } }, v[1])
            }))) : null,
        canMerge ? h('div', { className: 'dph-action-panel dph-merge-panel' },
          h('h3', null, h(Glyph, { name: 'merge', size: 14 }), ' ', t('pulls.merge')),
          h('div', { className: 'dph-row-actions' },
            h('select', { className: 'dph-select', style: { width: '150px' }, value: method, onChange: function (e) { setMethod(fieldValue(e)) }, 'aria-label': t('pulls.merge.method') },
              ['merge', 'squash', 'rebase'].map(function (m) { return h('option', { key: m, value: m }, m) })),
            h('label', { style: { display: 'inline-flex', gap: '6px', alignItems: 'center', fontSize: '12px' } },
              h('input', { type: 'checkbox', checked: deleteBranch, onChange: function (e) { setDeleteBranch(!!fieldChecked(e)) } }),
              t('pulls.delete.branch')),
            h('button', { type: 'button', className: 'dph-btn primary', disabled: busy || headMissing, onClick: function () { runAction('pull/merge', { method: method, expectedHeadSha: pull && pull.head ? pull.head.sha : '', deleteBranch: deleteBranch === true }, t('pulls.merge.confirm')) } }, t('pulls.merge'))),
          headMissing ? h('div', { className: 'dph-note' }, t('pulls.no.sha')) : null) : null,
        pull && pull.state === 'open' && props.writeEnabled && !canMerge ? h('div', { className: 'dph-note' }, t('pulls.only.open.merge')) : null,
        pull && pull.state === 'merged' ? h('div', { className: 'dph-note' }, t('pulls.merged')) : null)
    }

    return h('div', null,
      h('div', { className: 'dph-toolbar' },
        h(Segmented, { options: [{ value: 'open', label: t('pulls.open'), active: state === 'open' }, { value: 'closed', label: t('pulls.closed'), active: state === 'closed' }, { value: 'all', label: t('pulls.all'), active: state === 'all' }], onChange: function (v) { setState(v); setPage(1) } }),
        h('span', { className: 'grow' }),
        h('button', { type: 'button', className: 'dph-btn', onClick: load, disabled: busy }, h(Glyph, { name: 'refresh' }), t('refresh')),
        props.writeEnabled && hasCap(caps, 'pulls', 'create') ? h('button', { type: 'button', className: 'dph-btn primary', onClick: function () { setCreateDraft(function (prev) { return Object.assign({}, prev, { base: createDraft.base || project.defaultBranch || '' }) }); setShowForm(!showForm) } }, h(Glyph, { name: 'plus' }), t('pulls.new')) : null),
      h(ErrorBanner, { error: error }),
      showForm && props.writeEnabled ? h('div', { className: 'dph-form' },
        h('div', { className: 'dph-field' }, h('label', null, t('pulls.title') + ' *'), h('input', { className: 'dph-input', value: createDraft.title, onChange: function (e) { setCreateDraft(function (prev) { return Object.assign({}, prev, { title: fieldValue(e) }) }) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('pulls.head') + ' *'), h('input', { className: 'dph-input', value: createDraft.head, onChange: function (e) { setCreateDraft(function (prev) { return Object.assign({}, prev, { head: fieldValue(e) }) }) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('pulls.base') + ' *'), h('input', { className: 'dph-input', value: createDraft.base, onChange: function (e) { setCreateDraft(function (prev) { return Object.assign({}, prev, { base: fieldValue(e) }) }) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('pulls.body')), h('textarea', { className: 'dph-textarea', value: createDraft.body, onChange: function (e) { setCreateDraft(function (prev) { return Object.assign({}, prev, { body: fieldValue(e) }) }) } })),
        h('label', { style: { display: 'inline-flex', gap: '6px', alignItems: 'center', fontSize: '12px', marginBottom: '10px' } }, h('input', { type: 'checkbox', checked: createDraft.draft === true, onChange: function (e) { setCreateDraft(function (prev) { return Object.assign({}, prev, { draft: !!fieldChecked(e) }) }) } }), t('pulls.draft.option')),
        h('div', { className: 'dph-row-actions' },
          h('button', { type: 'button', className: 'dph-btn primary', disabled: busy, onClick: submitCreate }, t('pulls.create')),
          h('button', { type: 'button', className: 'dph-btn', onClick: function () { setShowForm(false) } }, t('cancel')))) : null,
      list && list.items.length === 0 ? h(Empty, { icon: 'pull' }, t('pulls.empty')) : null,
      list ? h('div', { className: 'dph-list' }, list.items.map(function (item) {
        return h('button', { key: item.id, type: 'button', className: 'dph-row', onClick: function () { openPull(item) } },
          h('span', { className: 'num' }, '#' + item.number),
          h('span', { style: { flex: '1 1 auto', minWidth: 0 } },
            h('div', { className: 'title' }, item.title, item.isDraft ? h(Badge, null, t('pulls.draft')) : null),
            h('div', { className: 'meta' },
              h(StateMark, { state: item.state }, stateLabel(item.state)),
              h('span', { className: 'dph-branch' }, h(Glyph, { name: 'branch', size: 12 }), item.head.ref + ' → ' + item.base.ref),
              item.author ? h('span', { className: 'dph-author' }, item.author.login) : null,
              h('span', { className: 'dph-time' }, shortTime(item.updatedAt)))))
      })) : null,
      list ? h(Pager, { page: { number: page, nextPage: list.page && list.page.nextPage, total: list.page && list.page.total }, onPage: setPage, busy: busy }) : null)
  }

  /** The main page: account status + repository list + one detail column. */
  function ProjectHubPage() {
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
    var load = React.useCallback(function () {
      setBusy(true)
      setError(null)
      Promise.all([api('status'), api('projects')]).then(function (results) {
        setStatus(results[0])
        setProjects(results[1].items)
        setProjectPage(1)
        setProjectMore(!!(results[1].page && results[1].page.nextPage))
        var fails = results[1].failures || []
        setProjectsNote(fails.length ? t('projects.partial') + ' ' + fails.map(function (f) { return (f.platform === 'github' ? 'GitHub' : 'Gitee') + ': ' + f.message }).join('; ') : null)
        setBusy(false)
      }).catch(function (err) { setError(err); setBusy(false) })
    }, [])
    React.useEffect(function () { load() }, [load])

    function loadMore() {
      if (busy) return
      var next = projectPage + 1
      setBusy(true)
      api('projects?page=' + next).then(function (result) {
        setProjects(function (prev) { return (prev || []).concat(result.items || []) })
        setProjectPage(next)
        setProjectMore(!!(result.page && result.page.nextPage))
        setBusy(false)
      }).catch(function (err) { setError(err); setBusy(false) })
    }

    var filtered = (projects || []).filter(function (p) {
      if (platformFilter !== 'all' && p.platform !== platformFilter) return false
      if (search && !p.path.toLowerCase().includes(search.toLowerCase())) return false
      return true
    })
    var policy = status ? status.policy : { writeEnabled: false }
    var selectedWritable = policy.writeEnabled === true && (!policy.allowRepos || policy.allowRepos.length === 0 || policy.allowRepos.indexOf(selected ? selected.path : '') !== -1)
    var caps = selected && status && status.capabilities ? status.capabilities[selected.platform] : null
    return h('div', { className: 'dph-root' },
      h('style', null, CSS),
      h('div', { className: 'dph-shell' },
        h('div', { className: 'dph-header' },
          h('div', { className: 'dph-heading' },
            h('span', { className: 'dph-brand', 'aria-hidden': 'true' }, h(EntryIcon, { size: 24 })),
            h('div', null,
              h('div', { className: 'dph-eyebrow' }, 'DSH · Project Board'),
              h('h2', { className: 'dph-title' }, t('page.title')),
              h('div', { className: 'dph-subtitle' }, t('page.subtitle')))),
          h('div', { className: 'dph-header-actions' },
            h('button', { type: 'button', className: 'dph-btn', onClick: load, disabled: busy }, h(Glyph, { name: 'refresh' }), t('refresh')))),
        h('div', { className: 'dph-status' },
          status ? status.accounts.map(function (a) {
            return h('span', { key: a.platform, className: 'dph-chip ' + (a.authenticated ? 'ok' : 'bad') },
              h('span', { className: 'dot' }),
              a.platform === 'github' ? 'GitHub' : 'Gitee',
              a.authenticated ? (a.login ? ' · ' + a.login : ' ' + t('accounts.ok')) : ' ' + t('accounts.fail'))
          }) : null,
          status && status.accounts.length === 0 ? h('span', { className: 'dph-chip bad' }, h('span', { className: 'dot' }), t('accounts.none')) : null,
          h('span', { className: 'dph-chip ' + (policy.writeEnabled ? 'warn' : 'ok') }, h('span', { className: 'dot' }), policy.writeEnabled ? t('policy.writable') : t('policy.readonly')),
          policy.writeEnabled && policy.dryRun ? h('span', { className: 'dph-chip warn' }, t('policy.dryrun')) : null),
        h(ErrorBanner, { error: error }),
        h('div', { className: 'dph-grid' },
          h('div', { className: 'dph-card dph-repos-card' },
            h('h3', null, t('projects')),
            h('input', { className: 'dph-input', placeholder: t('projects.search'), value: search, onChange: function (e) { setSearch(fieldValue(e)) }, 'aria-label': t('projects.search'), style: { marginBottom: '10px' } }),
            h(Segmented, { options: [{ value: 'all', label: t('projects.all'), active: platformFilter === 'all' }, { value: 'github', label: 'GitHub', active: platformFilter === 'github' }, { value: 'gitee', label: 'Gitee', active: platformFilter === 'gitee' }], onChange: setPlatformFilter }),
            projectsNote ? h('div', { className: 'dph-note' }, projectsNote) : null,
            projects === null ? h(Empty, { loading: true }, t('loading')) : filtered.length === 0 ? h(Empty, { icon: 'inbox' }, t('projects.empty')) : h('div', { className: 'dph-repos' },
              filtered.map(function (p) {
                var active = selected && projectKey(selected) === projectKey(p)
                return h('button', { key: projectKey(p), type: 'button', className: 'dph-repo' + (active ? ' active' : ''), 'aria-pressed': !!active, onClick: function () { setSelected(p); setError(null) } },
                  h('div', { className: 'name' }, p.path, p.private ? h(Badge, null, t('projects.private')) : null),
                  h('div', { className: 'meta' }, h('span', { className: 'dph-badge ' + p.platform }, p.platform === 'github' ? 'GitHub' : 'Gitee'), h('span', { className: 'dph-branch' }, h(Glyph, { name: 'branch', size: 12 }), p.defaultBranch || '')))
              }),
              projectMore ? h('button', { type: 'button', className: 'dph-btn', onClick: loadMore, disabled: busy, style: { marginTop: '10px' } }, t('projects.more')) : null)),
          h('div', { className: 'dph-card dph-main' },
            selected ? h('div', null,
              h('div', { className: 'dph-detail-head dph-repo-head' },
                h('div', { className: 'dph-repo-title' }, selected.path),
                h(PlatformBadge, { platform: selected.platform }),
                selected.webUrl ? h('a', { href: selected.webUrl, target: '_blank', rel: 'noreferrer', 'aria-label': 'GitHub / Gitee ↗' }, h(Glyph, { name: 'external', size: 14 })) : null),
              !policy.writeEnabled ? h('div', { className: 'dph-note' }, t('write.disabled')) : !selectedWritable ? h('div', { className: 'dph-note' }, t('write.not.allowed')) : null,
              h('div', { className: 'dph-tabs', role: 'tablist', style: { marginTop: '12px', marginBottom: '14px' } },
                [['issues', t('tabs.issues'), 'issue'], ['milestones', t('tabs.milestones'), 'milestone'], ['pulls', t('tabs.pulls'), 'pull']].map(function (item) {
                  return h('button', { key: item[0], type: 'button', role: 'tab', 'aria-selected': tab === item[0], className: 'dph-tab' + (tab === item[0] ? ' active' : ''), onClick: function () { setTab(item[0]) } }, h(Glyph, { name: item[2] }), item[1])
                })),
              tab === 'issues' ? h(IssuesView, { key: projectKey(selected), project: selected, writeEnabled: selectedWritable, caps: caps }) : tab === 'milestones' ? h(MilestonesView, { key: projectKey(selected), project: selected, writeEnabled: selectedWritable, caps: caps }) : h(PullsView, { key: projectKey(selected), project: selected, writeEnabled: selectedWritable, caps: caps })) : h(Empty, { icon: 'inbox' }, t('projects.empty'))))))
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
          return ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS }, ProjectHubPage)
        }))
        // One page in the official DSH Settings shell: tokens and governance policy.
        disposers.push(ctx.slots.inject('settings.section', function () {
          return ctx.slots.register({ name: 'settings.section', id: PANEL_ID, order: 60, label: function () { return t('settings.nav') }, locale: NS }, HubSettingsSection)
        }))
        disposers.push(ctx.slots.inject('settings.section.icon', function () {
          return ctx.slots.register({ name: 'settings.section.icon', id: PANEL_ID, order: 60, label: function () { return t('settings.nav') }, locale: NS }, EntryIcon)
        }))
        ctx.effect(function () {
          return function () {
            for (var i = 0; i < disposers.length; i++) { try { disposers[i]() } catch (err) {} }
          }
        }, 'dsh-project-hub: slots')
      }
    }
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
      dryRun: values.dryRun === true,
      allowRepos: (values.allowRepos || []).join('\n'),
      allowHosts: (values.allowHosts || []).join('\n'),
      github: { enabled: github.enabled !== false, tokenRef: github.tokenRef || '', apiBase: github.apiBase || '', ghCommand: github.ghCommand || '' },
      gitee: { enabled: gitee.enabled !== false, tokenRef: gitee.tokenRef || '', apiBase: gitee.apiBase || '' }
    }
  }

  function sourceLabel(source) {
    var key = 'settings.token.source.' + String(source || 'unknown')
    var label = t(key)
    return label === key ? t('settings.token.source.unknown') : label
  }

  function HubSettingsSection(props) {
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
      for (var j = 0; j < hosts.length; j++) {
        if (hosts[j].indexOf('://') >= 0 || !HOST_RE.test(hosts[j])) { setMessage({ kind: 'err', text: t('settings.validation.hosts') }); return }
      }
      var payload = {
        writeEnabled: form.writeEnabled === true,
        dryRun: form.dryRun === true,
        allowRepos: repos,
        allowHosts: hosts,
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
      return h('div', { className: 'dph-root dph-set-root' }, h('style', null, CSS), h('div', { className: 'dph-set-shell' }, h('p', { className: 'dph-set-sub', role: 'status' }, t('settings.loading'))))
    }
    if (error && !data) {
      return h('div', { className: 'dph-root dph-set-root' }, h('style', null, CSS),
        h('div', { className: 'dph-set-shell' },
          h('div', { className: 'dph-set-msg err', role: 'alert' }, t('settings.save.failed') + '：' + error.message),
          h('div', { className: 'dph-set-actions' }, h('button', { type: 'button', className: 'dph-btn', onClick: load }, t('refresh')))))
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
      return h('div', { className: 'dph-set-row', key: 'token-' + platform },
        h('div', { className: 'dph-set-row-text' },
          h('div', { className: 'dph-set-label' }, label + ' ' + t('settings.tokens'), h('span', { className: 'dph-set-pill ' + (configured ? 'ok' : 'muted') }, configured ? t('settings.token.configured') : t('settings.token.missing'))),
          h('div', { className: 'dph-set-hint' }, h('span', { className: 'dph-set-code' }, info.tokenRef || ''), configured ? ' · ' + sourceLabel(info.source) : ''),
          configured && info.masked ? h('div', { className: 'dph-set-hint' }, h('span', { className: 'dph-set-code' }, info.masked)) : null,
          h('div', { className: 'dph-set-hint' }, t('settings.env.hint').replace('{env}', info.envName || ''))),
        h('div', { className: 'dph-set-token-state' },
          h('div', { className: 'dph-set-field' },
            h('input', { className: 'dph-input dph-set-input', type: 'password', autoComplete: 'off', 'aria-label': label + ' token', disabled: !writableTokens || busy, placeholder: t('settings.token.placeholder').replace('{platform}', label), value: tokenDraft[platform], onChange: function (e) { var next = Object.assign({}, tokenDraft); next[platform] = fieldValue(e); setTokenDraft(next) } })),
          h('div', { className: 'dph-set-actions' },
            h('button', { type: 'button', className: 'dph-btn primary', disabled: !writableTokens || busy || !tokenDraft[platform].trim(), onClick: function () { saveToken(platform) } }, busy ? '…' : t('settings.token.save')),
            configured ? h('button', { type: 'button', className: 'dph-btn danger', disabled: !writableTokens || busy, onClick: function () { clearToken(platform) } }, t('settings.token.clear')) : null)))
    }

    function toggleRow(key, label, hint, checked, onChange) {
      return h('div', { className: 'dph-set-row', key: key },
        h('div', { className: 'dph-set-row-text' }, h('div', { className: 'dph-set-label' }, label), hint ? h('div', { className: 'dph-set-hint' }, hint) : null),
        h('label', { className: 'dph-set-toggle' }, h('input', { className: 'dph-set-check', type: 'checkbox', checked: checked, disabled: !writableConfig || saving !== '', onChange: function (e) { onChange(fieldChecked(e)) } })))
    }

    function platformFields(platform) {
      var p = form[platform]
      var label = PLATFORM_LABEL[platform]
      return h('div', { className: 'dph-set-card', key: platform },
        h('div', { className: 'dph-set-grid' },
          h('label', { className: 'dph-set-field' }, h('span', { className: 'dph-set-label' }, label + ' ' + t('settings.tokenRef')),
            h('input', { className: 'dph-input dph-set-input', value: p.tokenRef, disabled: !writableConfig || saving !== '', onChange: function (e) { patchPlatform(platform, { tokenRef: fieldValue(e) }) } }),
            h('span', { className: 'dph-set-hint' }, t('settings.tokenRef.hint').replace('{P}', platform.toUpperCase()).replace('{ENV}', platform === 'github' ? 'GITHUB_TOKEN' : 'GITEE_TOKEN'))),
          h('label', { className: 'dph-set-field' }, h('span', { className: 'dph-set-label' }, label + ' ' + t('settings.apiBase')),
            h('input', { className: 'dph-input dph-set-input', value: p.apiBase, placeholder: (data.defaults && data.defaults.apiBase && data.defaults.apiBase[platform]) || '', disabled: !writableConfig || saving !== '', onChange: function (e) { patchPlatform(platform, { apiBase: fieldValue(e) }) } }),
            h('span', { className: 'dph-set-hint' }, t('settings.apiBase.hint').replace('{url}', (data.defaults && data.defaults.apiBase && data.defaults.apiBase[platform]) || '')))),
        platform === 'github' ? h('label', { className: 'dph-set-field' }, h('span', { className: 'dph-set-label' }, t('settings.ghCommand')),
          h('input', { className: 'dph-input dph-set-input', value: p.ghCommand, disabled: !writableConfig || saving !== '', onChange: function (e) { patchPlatform(platform, { ghCommand: fieldValue(e) }) } }),
          h('span', { className: 'dph-set-hint' }, t('settings.ghCommand.hint'))) : null,
        h('label', { className: 'dph-set-toggle' }, h('input', { className: 'dph-set-check', type: 'checkbox', checked: p.enabled !== false, disabled: !writableConfig || saving !== '', onChange: function (e) { patchPlatform(platform, { enabled: fieldChecked(e) }) } }), h('span', null, t('settings.enabled').replace('{platform}', label))))
    }

    return h('div', { className: 'dph-root dph-set-root' },
      h('style', null, CSS),
      h('div', { className: 'dph-set-shell' },
        h('header', { className: 'dph-set-header' },
          h('div', { className: 'dph-set-eyebrow' }, 'DSH · dsh-project-hub'),
          h('h1', { className: 'dph-set-title' }, t('settings.title')),
          h('p', { className: 'dph-set-sub' }, t('settings.sub'))),
        message ? h('div', { className: 'dph-set-msg ' + (message.kind === 'ok' ? 'ok' : 'err'), role: message.kind === 'ok' ? 'status' : 'alert' }, message.text) : null,
        error ? h('div', { className: 'dph-set-msg err', role: 'alert' }, error.message) : null,
        !writableConfig ? h('div', { className: 'dph-set-msg err' }, t('settings.readonly.config')) : null,
        !writableTokens ? h('div', { className: 'dph-set-msg err' }, t('settings.readonly.tokens')) : null,
        h('section', { className: 'dph-set-section' },
          h('h2', { className: 'dph-set-section-title' }, t('settings.tokens')),
          h('p', { className: 'dph-set-hint' }, t('settings.tokens.hint')),
          h('div', { className: 'dph-set-card' }, tokenRow('github'), h('div', { className: 'dph-set-divider' }), tokenRow('gitee'))),
        h('section', { className: 'dph-set-section' },
          h('h2', { className: 'dph-set-section-title' }, t('settings.policy')),
          h('p', { className: 'dph-set-hint' }, t('settings.policy.hint')),
          h('div', { className: 'dph-set-card' },
            toggleRow('write', t('settings.writeEnabled'), t('settings.writeEnabled.hint'), form.writeEnabled, function (v) { patchForm(function () { return { writeEnabled: v } }) }),
            h('div', { className: 'dph-set-divider' }),
            toggleRow('dry', t('settings.dryRun'), t('settings.dryRun.hint'), form.dryRun, function (v) { patchForm(function () { return { dryRun: v } }) }),
            h('div', { className: 'dph-set-divider' }),
            h('label', { className: 'dph-set-field' }, h('span', { className: 'dph-set-label' }, t('settings.allowRepos')),
              h('textarea', { className: 'dph-input dph-set-input dph-set-textarea', rows: 3, placeholder: 'owner/repo', value: form.allowRepos, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { allowRepos: fieldValue(e) } }) } }),
              h('span', { className: 'dph-set-hint' }, t('settings.allowRepos.hint'))),
            h('label', { className: 'dph-set-field' }, h('span', { className: 'dph-set-label' }, t('settings.allowHosts')),
              h('textarea', { className: 'dph-input dph-set-input dph-set-textarea', rows: 2, placeholder: 'api.github.com', value: form.allowHosts, disabled: !writableConfig || saving !== '', onChange: function (e) { patchForm(function () { return { allowHosts: fieldValue(e) } }) } }),
              h('span', { className: 'dph-set-hint' }, t('settings.allowHosts.hint'))),
            h('div', { className: 'dph-set-actions' },
              h('button', { type: 'button', className: 'dph-btn primary', disabled: !writableConfig || saving !== '', onClick: savePolicy }, saving === 'policy' ? '…' : t('settings.save'))))),
        h('section', { className: 'dph-set-section' },
          h('h2', { className: 'dph-set-section-title' }, t('settings.advanced')),
          h('div', { className: 'dph-set-actions' }, h('button', { type: 'button', className: 'dph-btn', 'aria-expanded': advanced, onClick: function () { setAdvanced(!advanced) } }, t('settings.advanced') + (advanced ? ' ▴' : ' ▾'))),
          advanced ? h('div', null, platformFields('github'), h('div', { style: { height: '10px' } }), platformFields('gitee')) : null),
        h('section', { className: 'dph-set-section' },
          h('h2', { className: 'dph-set-section-title' }, t('settings.more')),
          h('p', { className: 'dph-set-hint' }, t('settings.more.body')))))
  }

  window.__ModuleLoader__.load({ id: PACKAGE, factory: factory })
})()

