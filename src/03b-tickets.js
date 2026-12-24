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
