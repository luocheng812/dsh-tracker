/**
 * 项目枢纽 — browser half. Registers one sidebar entry and one keyed main page.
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

  function projectKey(p) { return p.platform + '|' + p.path }


  function shortTime(value) {
    if (!value) return ''
    var d = new Date(value)
    if (isNaN(d.getTime())) return String(value)
    var now = Date.now()
    var diff = now - d.getTime()
    var day = 86400000
    if (diff >= 0 && diff < day) return Math.max(1, Math.round(diff / 3600000)) + ' 小时前'
    if (diff >= day && diff < day * 60) return Math.round(diff / day) + ' 天前'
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
      var nerr = new Error('网络错误：无法连接 DSH Host')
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

  /** Dictionaries. zh is the default; en covers core labels. */
  var ZH = {
    'entry.label': '项目枢纽',
    'page.title': '项目枢纽',
    'page.subtitle': 'GitHub · Gitee 的 Issue、Milestone 与 PR',
    'refresh': '刷新',
    'loading': '读取中…',
    'empty': '暂无内容',
    'projects': '仓库',
    'projects.all': '全部平台',
    'projects.search': '筛选仓库…',
    'projects.empty': '没有可见的仓库',
    'projects.private': '私有',
    'accounts': '账号',
    'accounts.none': '未配置任何平台令牌',
    'accounts.ok': '已连接',
    'accounts.fail': '不可用',
    'policy.readonly': '只读模式（写操作已关闭）',
    'policy.writable': '写操作已开启',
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
    'write.disabled': '写操作已关闭：在插件配置中设置 writeEnabled: true 后生效',
    'error': '出错',
    'confirm': '确认',
    'saved': '已完成',
  }

  var EN = {
    'entry.label': 'Project hub',
    'page.title': 'Project hub',
    'page.subtitle': 'Issues, milestones and pull requests across GitHub and Gitee',
    'refresh': 'Refresh',
    'loading': 'Loading…',
    'empty': 'Nothing here yet',
    'projects': 'Repositories',
    'projects.all': 'All platforms',
    'projects.search': 'Filter repositories…',
    'projects.empty': 'No visible repositories',
    'projects.private': 'private',
    'accounts': 'Accounts',
    'accounts.none': 'No platform token configured',
    'accounts.ok': 'Connected',
    'accounts.fail': 'Unavailable',
    'policy.readonly': 'Read-only (writes disabled)',
    'policy.writable': 'Writes enabled',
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
    'write.disabled': 'Writes are off: set writeEnabled: true in the plugin config',
    'error': 'Error',
    'confirm': 'Confirm',
    'saved': 'Done',
  }

  var CSS = `
.dph-root { --dph-bg: var(--dsw-alias-bg-base, #f6f7fb); --dph-surface: var(--dsw-alias-bg-layer-1, #fff); --dph-surface-2: var(--dsw-alias-bg-layer-2, #f1f3f8); --dph-line: var(--dsw-alias-border-l2, rgba(20,30,50,.12)); --dph-text: var(--dsw-alias-label-primary, #161a23); --dph-text-2: var(--dsw-alias-label-secondary, #5d6675); --dph-text-3: var(--dsw-alias-label-tertiary, #8a93a3); --dph-accent: var(--dsw-alias-state-business-primary, #4176e6); --dph-ok: var(--dsw-alias-state-success-primary, #22a878); --dph-warn: var(--dsw-alias-state-warn-primary, #e39a1c); --dph-err: var(--dsw-alias-state-error-primary, #e04747); --dph-radius: 14px; --dph-mono: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace); background: var(--dph-bg); color: var(--dph-text); height: 100%; overflow: auto; padding: 22px 26px 40px; box-sizing: border-box; font-size: 13px; line-height: 1.5; }
.dph-root * { box-sizing: border-box; }
.dph-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 14px; }
.dph-title { font-size: 22px; font-weight: 650; margin: 0; letter-spacing: -.01em; }
.dph-subtitle { color: var(--dph-text-2); font-size: 12.5px; margin-top: 3px; }
.dph-btn { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 13px; border-radius: 9px; border: 1px solid var(--dph-line); background: var(--dph-surface); color: var(--dph-text); font-size: 12.5px; cursor: pointer; white-space: nowrap; }
.dph-btn:hover { border-color: var(--dph-accent); color: var(--dph-accent); }
.dph-btn.primary { background: var(--dph-accent); border-color: var(--dph-accent); color: #fff; }
.dph-btn.primary:hover { color: #fff; filter: brightness(1.06); }
.dph-btn.danger { color: var(--dph-err); }
.dph-btn:disabled { opacity: .5; cursor: default; }
.dph-status { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.dph-chip { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 999px; border: 1px solid var(--dph-line); background: var(--dph-surface); font-size: 12px; color: var(--dph-text-2); }
.dph-chip .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dph-text-3); }
.dph-chip.ok .dot { background: var(--dph-ok); }
.dph-chip.bad .dot { background: var(--dph-err); }
.dph-chip.warn .dot { background: var(--dph-warn); }
.dph-grid { display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: 16px; align-items: start; }
@media (max-width: 980px) { .dph-grid { grid-template-columns: 1fr; } }
.dph-card { background: var(--dph-surface); border: 1px solid var(--dph-line); border-radius: var(--dph-radius); padding: 14px 15px; min-width: 0; }
.dph-card h3 { margin: 0 0 9px; font-size: 13px; font-weight: 650; }
.dph-input, .dph-select, .dph-textarea { width: 100%; border: 1px solid var(--dph-line); border-radius: 9px; background: var(--dph-surface); color: var(--dph-text); font-size: 13px; padding: 7px 9px; font-family: inherit; }
.dph-textarea { min-height: 96px; resize: vertical; }
.dph-field { margin-bottom: 10px; }
.dph-field label { display: block; font-size: 12px; color: var(--dph-text-2); margin-bottom: 4px; }
.dph-repo { display: block; width: 100%; text-align: left; border: 1px solid transparent; background: transparent; color: var(--dph-text); padding: 8px 10px; border-radius: 10px; cursor: pointer; margin-bottom: 2px; }
.dph-repo:hover { background: var(--dph-surface-2); }
.dph-repo.active { background: color-mix(in srgb, var(--dph-accent) 12%, transparent); border-color: color-mix(in srgb, var(--dph-accent) 35%, transparent); }
.dph-repo .name { font-weight: 600; font-size: 13px; overflow-wrap: anywhere; }
.dph-repo .meta { font-size: 11.5px; color: var(--dph-text-3); margin-top: 1px; }
.dph-badge { display: inline-block; font-size: 11px; padding: 0 7px; line-height: 18px; height: 18px; border-radius: 999px; background: var(--dph-surface-2); color: var(--dph-text-2); margin-left: 6px; vertical-align: 1px; }
.dph-badge.github { background: #24292f; color: #fff; }
.dph-badge.gitee { background: #c71d23; color: #fff; }
.dph-badge.open { background: color-mix(in srgb, var(--dph-ok) 16%, transparent); color: var(--dph-ok); }
.dph-badge.closed { background: var(--dph-surface-2); color: var(--dph-text-3); }
.dph-badge.merged { background: color-mix(in srgb, #8e6ce6 16%, transparent); color: #7a54e0; }
.dph-tabs { display: inline-flex; gap: 3px; padding: 3px; border-radius: 11px; border: 1px solid var(--dph-line); background: var(--dph-surface); margin-bottom: 10px; }
.dph-tab { height: 30px; padding: 0 14px; border: 0; border-radius: 8px; background: transparent; color: var(--dph-text-2); font-size: 12.5px; cursor: pointer; }
.dph-tab.active { background: color-mix(in srgb, var(--dph-accent) 13%, transparent); color: var(--dph-accent); font-weight: 600; }
.dph-toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 10px; }
.dph-toolbar .grow { flex: 1 1 auto; }
.dph-list { display: flex; flex-direction: column; gap: 6px; }
.dph-row { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border: 1px solid var(--dph-line); border-radius: 11px; background: var(--dph-surface); cursor: pointer; text-align: left; width: 100%; color: inherit; }
.dph-row:hover { border-color: color-mix(in srgb, var(--dph-accent) 45%, var(--dph-line)); }
.dph-row .title { font-weight: 600; font-size: 13px; overflow-wrap: anywhere; }
.dph-row .meta { color: var(--dph-text-3); font-size: 11.5px; margin-top: 3px; display: flex; flex-wrap: wrap; gap: 8px; }
.dph-row .num { color: var(--dph-text-3); font-family: var(--dph-mono); font-size: 12px; min-width: 34px; }
.dph-empty { color: var(--dph-text-3); padding: 26px 10px; text-align: center; }
.dph-error { background: color-mix(in srgb, var(--dph-err) 10%, transparent); border: 1px solid color-mix(in srgb, var(--dph-err) 35%, transparent); color: var(--dph-err); padding: 9px 11px; border-radius: 10px; margin-bottom: 10px; white-space: pre-wrap; }
.dph-note { background: color-mix(in srgb, var(--dph-warn) 10%, transparent); border: 1px solid color-mix(in srgb, var(--dph-warn) 35%, transparent); color: #9a6a08; padding: 9px 11px; border-radius: 10px; margin-bottom: 10px; }
.dph-pre { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--dph-surface-2); border: 1px solid var(--dph-line); border-radius: 10px; padding: 12px; font-family: var(--dph-mono); font-size: 12px; line-height: 1.55; max-height: 62vh; overflow: auto; }
.dph-detail-head { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 8px; }
.dph-detail-title { font-size: 17px; font-weight: 650; margin: 4px 0 8px; overflow-wrap: anywhere; }
.dph-prose { white-space: pre-wrap; overflow-wrap: anywhere; background: var(--dph-surface-2); border: 1px solid var(--dph-line); border-radius: 10px; padding: 11px; max-height: 42vh; overflow: auto; }
.dph-kv { display: flex; flex-wrap: wrap; gap: 6px 14px; color: var(--dph-text-2); font-size: 12px; margin: 6px 0 10px; }
.dph-bar { height: 6px; border-radius: 999px; background: var(--dph-surface-2); overflow: hidden; margin: 6px 0 4px; }
.dph-bar > span { display: block; height: 100%; background: var(--dph-ok); }
.dph-form { border: 1px dashed var(--dph-line); border-radius: 11px; padding: 12px; margin-bottom: 10px; background: var(--dph-surface); }
.dph-row-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin: 10px 0; }
.dph-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
`

  function EntryIcon(props) {
    var size = typeof props.size === 'number' ? props.size : 18
    return h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' },
      h('rect', { key: 1, x: 3, y: 4, width: 18, height: 16, rx: 3 }),
      h('path', { key: 2, d: 'M3 9h18' }),
      h('path', { key: 3, d: 'M8 13h3M8 16h6' }),
      h('circle', { key: 4, cx: 17.5, cy: 6.5, r: 0.6, fill: 'currentColor' }))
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
        return h('button', { key: opt.value, type: 'button', role: 'tab', 'aria-selected': opt.active, className: 'dph-tab' + (opt.active ? ' active' : ''), onClick: function () { props.onChange(opt.value) } }, opt.label)
      }))
  }

  /** Issues tab: list, filters, create form, detail with comments. */
  function IssuesView(props) {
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

    var load = React.useCallback(function () {
      setBusy(true)
      setError(null)
      api(withParams('issues', { platform: platform, project: path, state: state, q: search, limit: 50 })).then(function (page) {
        setList(page)
        setBusy(false)
      }).catch(function (err) { setError(err); setBusy(false) })
    }, [platform, path, state, search])

    React.useEffect(function () { load() }, [load])

    function openIssue(issue) {
      setSelected(issue.number)
      setDetail(null)
      setError(null)
      api(withParams('issue', { platform: platform, project: path, number: issue.number })).then(function (full) { setDetail(full) }).catch(function (err) { setError(err) })
    }

    function submitCreate() {
      if (!draft.title.trim()) { setError(new Error(t('issues.title') + ' ' + t('error'))); return }
      setBusy(true)
      setError(null)
      var payload = {
        platform: platform, project: path, title: draft.title.trim(), body: draft.body,
        labels: draft.labels ? draft.labels.split(',').map(function (s) { return s.trim() }).filter(Boolean) : undefined,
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

    function submitComment() {
      if (!comment.trim() || selected === null) return
      setBusy(true)
      setError(null)
      api('issue/comment', { method: 'POST', body: { platform: platform, project: path, number: selected, body: comment } }).then(function () {
        setComment('')
        setBusy(false)
        if (selected !== null) openIssue({ number: selected })
      }).catch(function (err) { setError(err); setBusy(false) })
    }

    if (selected !== null) {
      var issue = detail || list && list.items.find(function (i) { return i.number === selected }) || null
      return h('div', null,
        h('div', { className: 'dph-detail-head' },
          h('button', { type: 'button', className: 'dph-btn', onClick: function () { setSelected(null); setDetail(null); setError(null) } }, '← ' + t('issues.detail')),
          issue ? h(PlatformBadge, { platform: platform }) : null,
          issue ? h(Badge, { tone: issue.state }, t('issues.' + issue.state) || issue.state) : null),
        h(ErrorBanner, { error: error }),
        issue ? h('div', { className: 'dph-detail-title' }, '#' + issue.number + ' ' + issue.title) : h('div', { className: 'dph-empty' }, t('loading')),
        issue ? h('div', { className: 'dph-kv' },
          issue.author ? h('span', null, issue.author.login) : null,
          issue.createdAt ? h('span', null, shortTime(issue.createdAt)) : null,
          issue.milestone ? h('span', null, 'Milestone: ' + issue.milestone.title) : null,
          issue.labels.map(function (l, i) { return h('span', { key: i, className: 'dph-chip' }, l.name) }),
          issue.webUrl ? h('a', { href: issue.webUrl, target: '_blank', rel: 'noreferrer' }, '↗') : null) : null,
        issue && issue.body ? h('div', { className: 'dph-prose' }, issue.body) : null,
        h('div', { className: 'dph-row-actions' },
          h('button', { type: 'button', className: 'dph-btn', onClick: function () { setSelected(null); setDetail(null); setError(null) } }, '← ' + t('issues.detail'))),
        h('div', { className: 'dph-field' }, h('label', null, t('issues.comment')), h('textarea', { className: 'dph-textarea', value: comment, onChange: function (e) { setComment(fieldValue(e)) } })),
        h('div', { className: 'dph-row-actions' }, h('button', { type: 'button', className: 'dph-btn primary', disabled: busy || !comment.trim(), onClick: submitComment }, t('issues.comment.send'))))
    }

    return h('div', null,
      h('div', { className: 'dph-toolbar' },
        h(Segmented, { options: [{ value: 'open', label: t('issues.open'), active: state === 'open' }, { value: 'all', label: t('issues.all'), active: state === 'all' }], onChange: setState }),
        h('input', { className: 'dph-input', style: { maxWidth: '220px' }, placeholder: t('projects.search'), value: search, onChange: function (e) { setSearch(fieldValue(e)) } }),
        h('span', { className: 'grow' }),
        h('button', { type: 'button', className: 'dph-btn', onClick: load, disabled: busy }, t('refresh')),
        h('button', { type: 'button', className: 'dph-btn primary', onClick: function () { setShowForm(!showForm) } }, t('issues.new'))),
      h(ErrorBanner, { error: error }),
      showForm ? h('div', { className: 'dph-form' },
        h('div', { className: 'dph-field' }, h('label', null, t('issues.title') + ' *'), h('input', { className: 'dph-input', value: draft.title, onChange: function (e) { setDraft(Object.assign({}, draft, { title: fieldValue(e) })) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('issues.body')), h('textarea', { className: 'dph-textarea', value: draft.body, onChange: function (e) { setDraft(Object.assign({}, draft, { body: fieldValue(e) })) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('issues.labels')), h('input', { className: 'dph-input', value: draft.labels, onChange: function (e) { setDraft(Object.assign({}, draft, { labels: fieldValue(e) })) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('issues.assignee')), h('input', { className: 'dph-input', value: draft.assignee, onChange: function (e) { setDraft(Object.assign({}, draft, { assignee: fieldValue(e) })) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('issues.milestone')), h('input', { className: 'dph-input', value: draft.milestone, onChange: function (e) { setDraft(Object.assign({}, draft, { milestone: fieldValue(e) })) } })),
        h('div', { className: 'dph-row-actions' },
          h('button', { type: 'button', className: 'dph-btn primary', disabled: busy, onClick: submitCreate }, t('issues.create')),
          h('button', { type: 'button', className: 'dph-btn', onClick: function () { setShowForm(false) } }, t('issues.cancel')))) : null,
      list && list.items.length === 0 ? h('div', { className: 'dph-empty' }, t('issues.empty')) : null,
      list ? h('div', { className: 'dph-list' }, list.items.map(function (item) {
        return h('button', { key: item.id, type: 'button', className: 'dph-row', onClick: function () { openIssue(item) } },
          h('span', { className: 'num' }, '#' + item.number),
          h('span', { style: { flex: '1 1 auto', minWidth: 0 } },
            h('div', { className: 'title' }, item.title),
            h('div', { className: 'meta' },
              h('span', null, item.state),
              item.author ? h('span', null, item.author.login) : null,
              item.milestone ? h('span', null, item.milestone.title) : null,
              item.labels.map(function (l, i) { return h('span', { key: i }, '#' + l.name) }),
              h('span', null, shortTime(item.updatedAt)))))
      })) : null)
  }

  /** Milestones tab: list with progress, create form, delete. */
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

    var load = React.useCallback(function () {
      setBusy(true)
      setError(null)
      api(withParams('milestones', { platform: platform, project: path, state: state })).then(function (page) { setList(page.items); setBusy(false) }).catch(function (err) { setError(err); setBusy(false) })
    }, [platform, path, state])
    React.useEffect(function () { load() }, [load])

    function create() {
      if (!draft.title.trim()) { setError(new Error(t('milestones.title') + ' ' + t('error'))); return }
      if (platform === 'gitee' && !draft.due.trim()) { setError(new Error(t('milestones.required.due'))); return }
      setBusy(true)
      setError(null)
      api('milestone/create', { method: 'POST', body: { platform: platform, project: path, title: draft.title.trim(), dueOn: draft.due.trim() || undefined, description: draft.description } })
        .then(function () { setDraft({ title: '', due: '', description: '' }); setShowForm(false); setBusy(false); load() })
        .catch(function (err) { setError(err); setBusy(false) })
    }

    function remove(ms) {
      if (typeof window !== 'undefined' && window.confirm && !window.confirm(t('milestones.confirm') + ' ' + ms.title)) return
      setBusy(true)
      setError(null)
      api('milestone/delete', { method: 'POST', body: { platform: platform, project: path, number: ms.number } }).then(function () { setBusy(false); load() }).catch(function (err) { setError(err); setBusy(false) })
    }

    var years = []
    var today = new Date()
    for (var i = 0; i < 10; i++) {
      var y = today.getFullYear() - 1 + i
      years.push(h('option', { key: y, value: y + '-12-31' }, String(y) + '-12-31'))
    }

    return h('div', null,
      h('div', { className: 'dph-toolbar' },
        h(Segmented, { options: [{ value: 'open', label: t('milestones.open'), active: state === 'open' }, { value: 'all', label: t('milestones.all'), active: state === 'all' }], onChange: setState }),
        h('span', { className: 'grow' }),
        h('button', { type: 'button', className: 'dph-btn', onClick: load, disabled: busy }, t('refresh')),
        h('button', { type: 'button', className: 'dph-btn primary', onClick: function () { setShowForm(!showForm) } }, t('milestones.new'))),
      h(ErrorBanner, { error: error }),
      showForm ? h('div', { className: 'dph-form' },
        h('div', { className: 'dph-field' }, h('label', null, t('milestones.title') + ' *'), h('input', { className: 'dph-input', value: draft.title, onChange: function (e) { setDraft(Object.assign({}, draft, { title: fieldValue(e) })) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('milestones.due') + (platform === 'gitee' ? ' *' : '')), h('input', { className: 'dph-input', type: 'date', value: draft.due, onChange: function (e) { setDraft(Object.assign({}, draft, { due: fieldValue(e) })) } })),
        h('div', { className: 'dph-field' }, h('label', null, t('milestones.description')), h('textarea', { className: 'dph-textarea', value: draft.description, onChange: function (e) { setDraft(Object.assign({}, draft, { description: fieldValue(e) })) } })),
        h('div', { className: 'dph-row-actions' },
          h('button', { type: 'button', className: 'dph-btn primary', disabled: busy, onClick: create }, t('milestones.create')),
          h('button', { type: 'button', className: 'dph-btn', onClick: function () { setShowForm(false) } }, t('issues.cancel')))) : null,
      list && list.length === 0 ? h('div', { className: 'dph-empty' }, t('milestones.empty')) : null,
      list ? h('div', { className: 'dph-list' }, list.map(function (ms) {
        var total = (ms.openIssues || 0) + (ms.closedIssues || 0)
        var pct = total > 0 ? Math.round((ms.closedIssues / total) * 100) : 0
        return h('div', { key: ms.id, className: 'dph-card', style: { display: 'flex', gap: '12px', alignItems: 'flex-start', justifyContent: 'space-between' } },
          h('div', { style: { flex: '1 1 auto', minWidth: 0 } },
            h('div', { className: 'title', style: { fontWeight: 600 } }, ms.title, h(Badge, { tone: ms.state }, ms.state)),
            ms.description ? h('div', { style: { color: 'var(--dph-text-2)', fontSize: '12px', marginTop: '4px', whiteSpace: 'pre-wrap' } }, ms.description) : null,
            h('div', { className: 'dph-kv' },
              ms.dueOn ? h('span', null, t('milestones.due.short') + ' ' + shortTime(ms.dueOn)) : null,
              h('span', null, t('milestones.progress') + ' ' + (ms.closedIssues || 0) + '/' + total)),
            h('div', { className: 'dph-bar', role: 'progressbar', 'aria-valuenow': pct }, h('span', { style: { width: pct + '%' } }))),
          h('button', { type: 'button', className: 'dph-btn danger', disabled: busy, onClick: function () { remove(ms) } }, t('milestones.delete')))
      })) : null)
  }

  /** Pull requests tab: list, detail with diff, comment, review, merge, close. */
  function PullsView(props) {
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

    var load = React.useCallback(function () {
      setBusy(true)
      setError(null)
      api(withParams('pulls', { platform: platform, project: path, state: state, limit: 50 })).then(function (page) { setList(page); setBusy(false) }).catch(function (err) { setError(err); setBusy(false) })
    }, [platform, path, state])
    React.useEffect(function () { load() }, [load])

    function openPull(pull) {
      setSelected(pull.number)
      setDetail(null)
      setDiff(null)
      setError(null)
      api(withParams('pull', { platform: platform, project: path, number: pull.number })).then(function (full) { setDetail(full) }).catch(function (err) { setError(err) })
      api(withParams('pull/diff', { platform: platform, project: path, number: pull.number })).then(function (d) { setDiff(d) }).catch(function (err) { setDiff({ patch: '', error: err.message }) })
    }

    function runAction(pathName, payload, confirmText) {
      if (confirmText && typeof window !== 'undefined' && window.confirm && !window.confirm(confirmText)) return
      setBusy(true)
      setError(null)
      api(pathName, { method: 'POST', body: Object.assign({ platform: platform, project: path, number: selected }, payload) })
        .then(function () { setBusy(false); openPull({ number: selected }); load() })
        .catch(function (err) { setError(err); setBusy(false) })
    }

    if (selected !== null) {
      var pull = detail || list && list.items.find(function (p) { return p.number === selected }) || null
      var verdicts = platform === 'gitee' ? [['force', t('pulls.review.force')]] : [['approve', t('pulls.review.approve')], ['request_changes', t('pulls.review.request_changes')], ['comment', t('pulls.review.comment')]]
      return h('div', null,
        h('div', { className: 'dph-detail-head' },
          h('button', { type: 'button', className: 'dph-btn', onClick: function () { setSelected(null); setDetail(null); setDiff(null); setError(null) } }, '← ' + t('pulls.detail')),
          h(PlatformBadge, { platform: platform }),
          pull ? h(Badge, { tone: pull.state }, t('pulls.' + (pull.state === 'open' ? 'open' : pull.state === 'closed' ? 'closed' : 'merged')) || pull.state) : null,
          pull && pull.isDraft ? h(Badge, null, t('pulls.draft')) : null),
        h(ErrorBanner, { error: error }),
        pull ? h('div', { className: 'dph-detail-title' }, '#' + pull.number + ' ' + pull.title) : h('div', { className: 'dph-empty' }, t('loading')),
        pull ? h('div', { className: 'dph-kv' },
          pull.author ? h('span', null, pull.author.login) : null,
          h('span', null, pull.head.ref + ' → ' + pull.base.ref),
          pull.createdAt ? h('span', null, shortTime(pull.createdAt)) : null,
          pull.webUrl ? h('a', { href: pull.webUrl, target: '_blank', rel: 'noreferrer' }, '↗') : null) : null,
        pull && pull.body ? h('div', { className: 'dph-prose' }, pull.body) : null,
        h('div', { className: 'dph-row-actions' },
          h('button', { type: 'button', className: 'dph-btn', disabled: busy, onClick: function () { runAction('pull/close', { reopen: pull && pull.state === 'closed' }, null) } }, pull && pull.state === 'closed' ? t('pulls.reopen') : t('pulls.close'))),
        h('h3', { style: { fontSize: '13px', margin: '14px 0 8px' } }, t('pulls.diff')),
        diff ? (diff.patch ? h('pre', { className: 'dph-pre' }, diff.patch) : h('div', { className: 'dph-empty' }, t('pulls.no.diff'))) : h('div', { className: 'dph-empty' }, t('loading')),
        h('h3', { style: { fontSize: '13px', margin: '14px 0 8px' } }, t('pulls.comment')),
        h('div', { className: 'dph-field' }, h('textarea', { className: 'dph-textarea', value: comment, onChange: function (e) { setComment(fieldValue(e)) } })),
        h('div', { className: 'dph-row-actions' },
          h('button', { type: 'button', className: 'dph-btn', disabled: busy || !comment.trim(), onClick: function () { runAction('pull/comment', { body: comment }, null); setComment('') } }, t('pulls.comment'))),
        h('h3', { style: { fontSize: '13px', margin: '14px 0 8px' } }, t('pulls.review.approve')),
        h('div', { className: 'dph-row-actions' },
          verdicts.map(function (v) {
            return h('button', { key: v[0], type: 'button', className: 'dph-btn', disabled: busy, onClick: function () { runAction('pull/review', { verdict: v[0], body: comment, force: v[0] === 'force' }, null) } }, v[1])
          })),
        h('h3', { style: { fontSize: '13px', margin: '14px 0 8px' } }, t('pulls.merge')),
        h('div', { className: 'dph-row-actions' },
          h('select', { className: 'dph-select', style: { width: '150px' }, value: method, onChange: function (e) { setMethod(fieldValue(e)) } },
            ['merge', 'squash', 'rebase'].map(function (m) { return h('option', { key: m, value: m }, m) })),
          h('button', { type: 'button', className: 'dph-btn primary', disabled: busy || !pull || pull.state !== 'open', onClick: function () { runAction('pull/merge', { method: method, expectedHeadSha: pull && pull.head.sha }, t('pulls.merge.confirm')) } }, t('pulls.merge'))))
    }

    return h('div', null,
      h('div', { className: 'dph-toolbar' },
        h(Segmented, { options: [{ value: 'open', label: t('pulls.open'), active: state === 'open' }, { value: 'closed', label: t('pulls.closed'), active: state === 'closed' }, { value: 'all', label: t('pulls.all'), active: state === 'all' }], onChange: setState }),
        h('span', { className: 'grow' }),
        h('button', { type: 'button', className: 'dph-btn', onClick: load, disabled: busy }, t('refresh'))),
      h(ErrorBanner, { error: error }),
      list && list.items.length === 0 ? h('div', { className: 'dph-empty' }, t('pulls.empty')) : null,
      list ? h('div', { className: 'dph-list' }, list.items.map(function (item) {
        return h('button', { key: item.id, type: 'button', className: 'dph-row', onClick: function () { openPull(item) } },
          h('span', { className: 'num' }, '#' + item.number),
          h('span', { style: { flex: '1 1 auto', minWidth: 0 } },
            h('div', { className: 'title' }, item.title, item.isDraft ? h(Badge, null, t('pulls.draft')) : null),
            h('div', { className: 'meta' },
              h('span', null, item.state),
              h('span', null, item.head.ref + ' → ' + item.base.ref),
              item.author ? h('span', null, item.author.login) : null,
              h('span', null, shortTime(item.updatedAt)))))
      })) : null)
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

    var load = React.useCallback(function () {
      setBusy(true)
      setError(null)
      Promise.all([api('status'), api('projects')]).then(function (results) {
        setStatus(results[0])
        setProjects(results[1].items)
        setBusy(false)
      }).catch(function (err) { setError(err); setBusy(false) })
    }, [])
    React.useEffect(function () { load() }, [load])

    var filtered = (projects || []).filter(function (p) {
      if (platformFilter !== 'all' && p.platform !== platformFilter) return false
      if (search && !p.path.toLowerCase().includes(search.toLowerCase())) return false
      return true
    })
    var policy = status ? status.policy : { writeEnabled: false }
    return h('div', { className: 'dph-root' },
      h('style', null, CSS),
      h('div', { className: 'dph-header' },
        h('div', null,
          h('h2', { className: 'dph-title' }, t('page.title')),
          h('div', { className: 'dph-subtitle' }, t('page.subtitle'))),
        h('button', { type: 'button', className: 'dph-btn', onClick: load, disabled: busy }, t('refresh'))),
      h('div', { className: 'dph-status' },
        status ? status.accounts.map(function (a) {
          return h('span', { key: a.platform, className: 'dph-chip ' + (a.authenticated ? 'ok' : 'bad') },
            h('span', { className: 'dot' }),
            a.platform === 'github' ? 'GitHub' : 'Gitee',
            a.authenticated ? (a.login ? ' · ' + a.login : ' ' + t('accounts.ok')) : ' ' + t('accounts.fail'))
        }) : null,
        status && status.accounts.length === 0 ? h('span', { className: 'dph-chip bad' }, h('span', { className: 'dot' }), t('accounts.none')) : null,
        h('span', { className: 'dph-chip ' + (policy.writeEnabled ? 'warn' : 'ok') }, h('span', { className: 'dot' }), policy.writeEnabled ? t('policy.writable') : t('policy.readonly'))),
      h(ErrorBanner, { error: error }),
      h('div', { className: 'dph-grid' },
        h('div', { className: 'dph-card' },
          h('h3', null, t('projects')),
          h('input', { className: 'dph-input', placeholder: t('projects.search'), value: search, onChange: function (e) { setSearch(fieldValue(e)) }, style: { marginBottom: '8px' } }),
          h(Segmented, { options: [{ value: 'all', label: t('projects.all'), active: platformFilter === 'all' }, { value: 'github', label: 'GitHub', active: platformFilter === 'github' }, { value: 'gitee', label: 'Gitee', active: platformFilter === 'gitee' }], onChange: setPlatformFilter }),
          projects === null ? h('div', { className: 'dph-empty' }, t('loading')) : filtered.length === 0 ? h('div', { className: 'dph-empty' }, t('projects.empty')) : h('div', null,
            filtered.map(function (p) {
              var active = selected && projectKey(selected) === projectKey(p)
              return h('button', { key: projectKey(p), type: 'button', className: 'dph-repo' + (active ? ' active' : ''), onClick: function () { setSelected(p); setError(null) } },
                h('div', { className: 'name' }, p.path, p.private ? h(Badge, null, t('projects.private')) : null),
                h('div', { className: 'meta' }, h('span', { className: 'dph-badge ' + p.platform }, p.platform === 'github' ? 'GitHub' : 'Gitee'), ' ' + (p.defaultBranch || '')))
            }))),
        h('div', { className: 'dph-card' },
          selected ? h('div', null,
            h('div', { className: 'dph-detail-head' },
              h('div', { style: { fontWeight: 650, fontSize: '14px' } }, selected.path),
              h(PlatformBadge, { platform: selected.platform }),
              selected.webUrl ? h('a', { href: selected.webUrl, target: '_blank', rel: 'noreferrer' }, '↗') : null),
            !policy.writeEnabled ? h('div', { className: 'dph-note' }, t('write.disabled')) : null,
            h('div', { className: 'dph-tabs', role: 'tablist', style: { marginTop: '10px' } },
              [['issues', t('tabs.issues')], ['milestones', t('tabs.milestones')], ['pulls', t('tabs.pulls')]].map(function (item) {
                return h('button', { key: item[0], type: 'button', role: 'tab', 'aria-selected': tab === item[0], className: 'dph-tab' + (tab === item[0] ? ' active' : ''), onClick: function () { setTab(item[0]) } }, item[1])
              })),
            tab === 'issues' ? h(IssuesView, { project: selected, writeEnabled: policy.writeEnabled }) : tab === 'milestones' ? h(MilestonesView, { project: selected, writeEnabled: policy.writeEnabled }) : h(PullsView, { project: selected, writeEnabled: policy.writeEnabled })) : h('div', { className: 'dph-empty' }, t('projects.empty')))))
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
        ctx.effect(function () {
          return function () {
            for (var i = 0; i < disposers.length; i++) { try { disposers[i]() } catch (err) {} }
          }
        }, 'dsh-project-hub: slots')
      }
    }
  }

  window.__ModuleLoader__.load({ id: PACKAGE, factory: factory })
})()

