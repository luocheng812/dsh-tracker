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
