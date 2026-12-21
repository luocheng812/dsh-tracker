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