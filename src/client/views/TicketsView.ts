/** M2 ticket view: durable work orders + worker sessions. */
import { h, React } from '../h.ts'
import { api } from '../api.ts'
import { t } from '../i18n.ts'
import { PLATFORM_IDS } from '../../shared/platforms-meta.ts'
import { platformName, Empty, ErrorBanner, Segmented, fieldValue } from '../components/common.ts'
import { openSession } from '../ui-nav.ts'

export function TicketsView(props: any) {
  const onChanged = props.onChanged
  const tick = props.tick
  const listHook = React.useState<any>(null)
  const list = listHook[0]
  const setList = listHook[1]
  const errorHook = React.useState<any>(null)
  const error = errorHook[0]
  const setError = errorHook[1]
  const busyHook = React.useState<any>(false)
  const busy = busyHook[0]
  const setBusy = busyHook[1]
  const selectedHook = React.useState<any>(null)
  const selected = selectedHook[0]
  const setSelected = selectedHook[1]
  const detailHook = React.useState<any>(null)
  const detail = detailHook[0]
  const setDetail = detailHook[1]
  const stateFilterHook = React.useState<any>('')
  const stateFilter = stateFilterHook[0]
  const setStateFilter = stateFilterHook[1]
  const titleHook = React.useState<any>('')
  const newTitle = titleHook[0]
  const setNewTitle = titleHook[1]
  const bodyHook = React.useState<any>('')
  const newBody = bodyHook[0]
  const setNewBody = bodyHook[1]
  const platformHook = React.useState<any>('github')
  const newPlatform = platformHook[0]
  const setNewPlatform = platformHook[1]
  const projectHook = React.useState<any>('')
  const newProject = projectHook[0]
  const setNewProject = projectHook[1]
  const numberHook = React.useState<any>('')
  const newNumber = numberHook[0]
  const setNewNumber = numberHook[1]
  const noticeHook = React.useState<any>(null)
  const notice = noticeHook[0]
  const setNotice = noticeHook[1]
  const steerHook = React.useState<any>('')
  const steerText = steerHook[0]
  const setSteerText = steerHook[1]
  const answerHook = React.useState<any>('')
  const answerText = answerHook[0]
  const setAnswerText = answerHook[1]
  const routerHook = React.useState<any>(null)
  const router = routerHook[0]
  const setRouter = routerHook[1]
  const inboxHook = React.useState<any>(null)
  const inbox = inboxHook[0]
  const setInbox = inboxHook[1]
  const execEnvHook = React.useState<any>('')
  const execEnvId = execEnvHook[0]
  const setExecEnvId = execEnvHook[1]
  const execUnsbHook = React.useState<any>(false)
  const execUnsb = execUnsbHook[0]
  const setExecUnsb = execUnsbHook[1]
  const execResolvedHook = React.useState<any>(null)
  const execResolved = execResolvedHook[0]
  const setExecResolved = execResolvedHook[1]
  const execResolvingHook = React.useState<any>(false)
  const execResolving = execResolvingHook[0]
  const setExecResolving = execResolvingHook[1]
  const timerRef = React.useRef<any>(null)
  const listSeq = React.useRef<any>(0)
  const detailSeq = React.useRef<any>(0)
  const flowHook = React.useState<any>(null)
  const flow = flowHook[0]
  const setFlow = flowHook[1]
  const flowSeq = React.useRef<any>(0)

  const load = React.useCallback(
    function () {
      const seq = ++listSeq.current
      api('tickets' + (stateFilter ? '?state=' + encodeURIComponent(stateFilter) : ''))
        .then(function (value: any) {
          if (seq !== listSeq.current) return
          setList(value)
          setError(null)
        })
        .catch(function (err: any) {
          if (seq !== listSeq.current) return
          setError(err)
        })
    },
    [stateFilter]
  )

  // Fetch the currently selected ticket. Every detail fetch bumps detailSeq so an older,
  // slower response can never overwrite a newer one (the 3s timer overlaps with clicks and
  // with the list refresh).
  const loadDetail = React.useCallback(
    function () {
      if (!selected) {
        setDetail(null)
        return
      }
      const seq = ++detailSeq.current
      api('ticket?id=' + encodeURIComponent(selected))
        .then(function (value: any) {
          if (seq !== detailSeq.current) return
          setDetail(value)
          setError(null)
        })
        .catch(function (err: any) {
          if (seq !== detailSeq.current) return
          setError(err)
        })
    },
    [selected]
  )

  React.useEffect(
    function () {
      let cancelled = false
      api('router')
        .then(function (value: any) {
          if (!cancelled) setRouter(value || null)
        })
        .catch(function () {})
      api('inbox/attention')
        .then(function (value: any) {
          if (!cancelled) setInbox(value || null)
        })
        .catch(function () {})
      return function () {
        cancelled = true
      }
    },
    [tick]
  )

  function markAttentionRead() {
    api('inbox/read', { method: 'POST', body: {} })
      .then(function () {
        return api('inbox/attention')
      })
      .then(function (value: any) {
        setInbox(value || null)
      })
      .catch(function () {})
  }

  React.useEffect(
    function () {
      load()
    },
    [load, tick]
  )

  React.useEffect(
    function () {
      if (detail && detail.state === 'running') {
        // While a worker runs, refresh BOTH the list and the detail: the list total does not
        // change during a run, so the list effect alone never re-fetches the selected ticket.
        timerRef.current = setInterval(function () {
          load()
          loadDetail()
        }, 3000)
        return function () {
          if (timerRef.current) clearInterval(timerRef.current)
          return undefined
        }
      }
      return undefined
    },
    [detail && detail.state, load, loadDetail]
  )

  React.useEffect(
    function () {
      loadDetail()
    },
    [loadDetail, tick, list && list.total]
  )

  // Flow view (#6): derived stage + next steps from the Host. Missing route (older Host)
  // is treated as "no flow", never as an error for the ticket itself.
  React.useEffect(
    function () {
      if (!selected) {
        setFlow(null)
        return
      }
      const seq = ++flowSeq.current
      api('flow?id=' + encodeURIComponent(selected))
        .then(function (value: any) {
          if (seq === flowSeq.current) setFlow(value && value.ticketId ? value : null)
        })
        .catch(function () {
          if (seq === flowSeq.current) setFlow(null)
        })
    },
    [selected, tick, detail && detail.updatedAt]
  )

  function after() {
    load()
    loadDetail()
    if (onChanged) onChanged()
  }

  function resolveExec() {
    const envId = execEnvId.trim()
    if (!envId) return
    setExecResolving(true)
    setExecResolved(null)
    api('execution/resolve', { method: 'POST', body: { envId: envId } })
      .then(function (value: any) {
        setExecResolving(false)
        setExecResolved(value || { found: false })
        if (value && value.found && value.env && value.env.execHandle) {
          // Auto-fill the handle in the field so the create payload carries it.
          setExecEnvId(execEnvId)
        }
      })
      .catch(function (err: any) {
        setExecResolving(false)
        setExecResolved({ found: false, reason: String(err && err.message ? err.message : err) })
      })
  }

  function create(runNow: any) {
    if (busy) return
    if (!newTitle.trim() || !newProject.trim()) {
      setNotice({ kind: 'err', text: t('tickets.new.title') + ' / ' + t('tickets.new.project') })
      return
    }
    setBusy(true)
    setNotice(null)
    api('ticket/create', {
      method: 'POST',
      body: {
        platform: newPlatform,
        project: newProject.trim(),
        title: newTitle.trim(),
        body: newBody,
        number: newNumber.trim() || undefined,
        execution: execEnvId.trim()
          ? {
              backend: 'anydev',
              envId: execEnvId.trim(),
              ...(execResolved && execResolved.found && execResolved.env && execResolved.env.execHandle
                ? { execHandle: execResolved.env.execHandle }
                : {}),
              ...(execUnsb ? { unsandboxed: true } : {})
            }
          : { backend: 'local' }
      }
    })
      .then(function (value: any) {
        setSelected(value.id)
        setNewTitle('')
        setNewBody('')
        setNewNumber('')
        setExecEnvId('')
        setExecUnsb(false)
        setExecResolved(null)
        if (runNow) return api('ticket/run', { method: 'POST', body: { id: value.id } })
        return null
      })
      .then(function () {
        setBusy(false)
        after()
      })
      .catch(function (err: any) {
        setBusy(false)
        setNotice({ kind: 'err', text: err.message })
      })
  }

  function act(path: any, id: any) {
    if (busy) return
    setBusy(true)
    setNotice(null)
    api(path, { method: 'POST', body: { id: id } })
      .then(function () {
        setBusy(false)
        after()
      })
      .catch(function (err: any) {
        setBusy(false)
        setNotice({ kind: 'err', text: err.message })
      })
  }

  function sendAnswer(id: any) {
    if (busy || !answerText.trim()) return
    setBusy(true)
    setNotice(null)
    api('ticket/answer', { method: 'POST', body: { id: id, answer: answerText } })
      .then(function () {
        setAnswerText('')
        setBusy(false)
        setNotice({ kind: 'ok', text: t('tickets.help.answered') })
        loadDetail()
        load()
        if (onChanged) onChanged()
      })
      .catch(function (err: any) {
        setBusy(false)
        setNotice({ kind: 'err', text: String(err && err.message ? err.message : err) })
      })
  }

  function sendSteer(id: any) {
    if (busy || !steerText.trim()) return
    setBusy(true)
    setNotice(null)
    api('ticket/message', { method: 'POST', body: { id: id, message: steerText } })
      .then(function (value: any) {
        setBusy(false)
        setSteerText('')
        setNotice({ kind: 'ok', text: t('tickets.message.sent') + ': ' + (value && value.messageId ? value.messageId : '') })
        after()
      })
      .catch(function (err: any) {
        setBusy(false)
        setNotice({ kind: 'err', text: err.message })
      })
  }

  function poll() {
    if (busy) return
    setBusy(true)
    setNotice(null)
    api('ticket/poll', { method: 'POST', body: {} })
      .then(function (value: any) {
        setBusy(false)
        setNotice({
          kind: 'ok',
          text: t('tickets.poll') + ': ' + (value && value.created != null ? value.created : JSON.stringify(value).slice(0, 200))
        })
        after()
      })
      .catch(function (err: any) {
        setBusy(false)
        setNotice({ kind: 'err', text: err.message })
      })
  }

  if (list && list.enabled === false) {
    return h('div', { className: 'dtr-card dtr-main' }, h(Empty, { icon: 'inbox' }, t('tickets.engine.off')))
  }
  const items = (list && list.items) || []
  const counts: Record<string, number> = { queued: 0, running: 0, waiting_input: 0, done: 0, failed: 0 }
  for (let i = 0; i < items.length; i++) if (counts[items[i].state] != null) counts[items[i].state]++

  return h(
    'div',
    null,
    h(
      'div',
      { className: 'dtr-stats' },
      h(
        'div',
        { className: 'dtr-stat' },
        h('div', { className: 'dtr-stat-num' }, counts.queued),
        h('div', { className: 'dtr-stat-label' }, t('tickets.state.queued'))
      ),
      h(
        'div',
        { className: 'dtr-stat' + (counts.running > 0 ? ' alert' : '') },
        h('div', { className: 'dtr-stat-num' }, counts.running),
        h('div', { className: 'dtr-stat-label' }, t('tickets.state.running'))
      ),
      h(
        'div',
        { className: 'dtr-stat' + (counts.waiting_input > 0 ? ' alert' : '') },
        h('div', { className: 'dtr-stat-num' }, counts.waiting_input),
        h('div', { className: 'dtr-stat-label' }, t('tickets.state.waiting_input'))
      ),
      h(
        'div',
        { className: 'dtr-stat' },
        h('div', { className: 'dtr-stat-num' }, counts.done),
        h('div', { className: 'dtr-stat-label' }, t('tickets.state.done'))
      ),
      h(
        'div',
        { className: 'dtr-stat' + (counts.failed > 0 ? ' alert' : '') },
        h('div', { className: 'dtr-stat-num' }, counts.failed),
        h('div', { className: 'dtr-stat-label' }, t('tickets.state.failed'))
      )
    ),
    inbox && inbox.items && inbox.items.length
      ? h(
          'div',
          { className: 'dtr-card', role: 'status', 'aria-label': t('tickets.inbox.title'), style: { marginTop: '12px' } },
          h(
            'div',
            { className: 'dtr-note' },
            h('strong', null, t('tickets.inbox.title') + ' (' + (inbox.unread || 0) + ' ' + t('tickets.inbox.unread') + ')'),
            inbox.unread > 0
              ? h(
                  'button',
                  { type: 'button', className: 'dtr-btn', style: { marginLeft: '10px' }, onClick: markAttentionRead },
                  t('tickets.inbox.markRead')
                )
              : null
          ),
          (inbox.items || []).slice(0, 8).map(function (it: any) {
            return h(
              'div',
              { key: it.key, className: 'dtr-note' },
              '· [' + t('tickets.inbox.kind.' + it.kind) + '] ' + it.ticketId + ' · ' + it.title + ' — ' + it.detail
            )
          })
        )
      : null,
    h('p', { className: 'dtr-set-hint' }, t('tickets.hint')),
    router && (router.sessionId || router.enabled)
      ? h(
          'div',
          { className: 'dtr-note' },
          h('span', null, t('tickets.router.label') + ': ' + (router.sessionId || t('tickets.router.notCreated')) + ' '),
          router.sessionId
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'dtr-btn sm',
                  onClick: function () {
                    openSession(String(router.sessionId))
                  }
                },
                t('tickets.router.open')
              )
            : null,
          router.leadSessionId
            ? h('span', { className: 'dtr-set-hint' }, ' · ' + t('tickets.router.lead') + ': ' + router.leadSessionId)
            : null
        )
      : null,

    error ? h(ErrorBanner, { error: error }) : null,
    notice ? h('div', { className: 'dtr-note' }, notice.text) : null,
    h(
      'div',
      { className: 'dtr-lgrid' },
      h(
        'div',
        { className: 'dtr-card dtr-lside' },
        h('div', { className: 'dtr-lside-head' }, h('h3', null, t('tickets.title')), h('span', { className: 'dtr-lcount' }, items.length)),
        h(Segmented, {
          options: [
            { value: '', label: t('local.filter.all'), active: stateFilter === '' },
            { value: 'queued', label: t('tickets.state.queued'), active: stateFilter === 'queued' },
            { value: 'running', label: t('tickets.state.running'), active: stateFilter === 'running' },
            { value: 'waiting_input', label: t('tickets.state.waiting_input'), active: stateFilter === 'waiting_input' },
            { value: 'failed', label: t('tickets.state.failed'), active: stateFilter === 'failed' },
            { value: 'done', label: t('tickets.state.done'), active: stateFilter === 'done' }
          ],
          onChange: setStateFilter,
          busy: busy
        }),
        h(
          'div',
          { className: 'dtr-row-actions', style: { margin: '8px 0' } },
          h('button', { type: 'button', className: 'dtr-btn', disabled: busy, onClick: poll }, t('tickets.poll')),
          h(
            'button',
            {
              type: 'button',
              className: 'dtr-btn',
              disabled: busy,
              onClick: function () {
                load()
              }
            },
            t('tickets.refresh')
          )
        ),
        items.length === 0
          ? h(Empty, { icon: 'inbox' }, t('tickets.empty'))
          : h(
              'div',
              { className: 'dtr-repos' },
              items.map(function (item: any) {
                return h(
                  'button',
                  {
                    key: item.id,
                    type: 'button',
                    className: 'dtr-repo' + (selected === item.id ? ' active' : ''),
                    'aria-pressed': selected === item.id,
                    onClick: function () {
                      setSelected(item.id)
                    }
                  },
                  h('div', { className: 'name' }, item.title),
                  h(
                    'div',
                    { className: 'meta' },
                    h('span', { className: 'dtr-badge' }, t('tickets.state.' + item.state)),
                    item.state === 'queued' && item.requiresApproval && item.approved !== true
                      ? h('span', { className: 'dtr-badge' }, t('tickets.approval.badge'))
                      : null,
                    item.help && item.state === 'waiting_input' ? h('span', { className: 'dtr-badge' }, t('tickets.detail.help')) : null,
                    h('span', null, item.platform + ':' + item.project + (item.number ? ' #' + item.number : '')),
                    h('span', null, t('tickets.trigger.' + item.trigger))
                  )
                )
              })
            )
      ),
      h(
        'div',
        { className: 'dtr-card dtr-main' },
        h(
          'div',
          { className: 'dtr-tabs', role: 'tablist', style: { marginBottom: '12px' } },
          h('button', { type: 'button', className: 'dtr-tab active' }, t('tickets.new'))
        ),
        h(
          'div',
          { className: 'dtr-form' },
          h(
            'div',
            { className: 'dtr-form-row' },
            h(
              'label',
              { className: 'dtr-field' },
              h('span', null, t('tickets.new.platform')),
              h(
                'select',
                {
                  className: 'dtr-input',
                  value: newPlatform,
                  onChange: function (e: any) {
                    setNewPlatform(fieldValue(e))
                  }
                },
                PLATFORM_IDS.map(function (id: any) {
                  return h('option', { key: id, value: id }, platformName(id))
                })
              )
            ),
            h(
              'label',
              { className: 'dtr-field' },
              h('span', null, t('tickets.new.project')),
              h('input', {
                className: 'dtr-input',
                value: newProject,
                placeholder: 'owner/repo',
                onChange: function (e: any) {
                  setNewProject(fieldValue(e))
                }
              })
            )
          ),
          h(
            'label',
            { className: 'dtr-field' },
            h('span', null, t('tickets.new.title')),
            h('input', {
              className: 'dtr-input',
              value: newTitle,
              onChange: function (e: any) {
                setNewTitle(fieldValue(e))
              }
            })
          ),
          h(
            'div',
            { className: 'dtr-form-row' },
            h(
              'label',
              { className: 'dtr-field' },
              h('span', null, t('tickets.new.number')),
              h('input', {
                className: 'dtr-input',
                value: newNumber,
                onChange: function (e: any) {
                  setNewNumber(fieldValue(e))
                }
              })
            ),
            h(
              'label',
              { className: 'dtr-field' },
              h('span', null, t('tickets.new.execEnv')),
              h('input', {
                className: 'dtr-input',
                value: execEnvId,
                placeholder: 'evnIns-... (可选)',
                onChange: function (e: any) {
                  setExecEnvId(fieldValue(e))
                  setExecResolved(null)
                }
              }),
              execEnvId.trim()
                ? h(
                    'button',
                    {
                      type: 'button',
                      className: 'dtr-btn sm',
                      disabled: execResolving === true,
                      onClick: resolveExec
                    },
                    execResolving ? '…' : t('tickets.new.resolve')
                  )
                : null,
              execResolved
                ? h(
                    'small',
                    { className: 'dtr-set-hint' },
                    execResolved.found && execResolved.env
                      ? t('tickets.new.execResolved') +
                          ' · ' +
                          (execResolved.env.name || execResolved.env.envId || '') +
                          ' · ' +
                          (execResolved.env.status || '?') +
                          (execResolved.env.execHandle ? ' · ' + execResolved.env.execHandle : '') +
                          (execResolved.env.expectedStopTime
                            ? ' · ' + t('tickets.new.execStopTime') + ' ' + execResolved.env.expectedStopTime
                            : '')
                      : execResolved.reason || t('tickets.new.execResolveFailed')
                  )
                : null
            )
          ),
          execEnvId.trim()
            ? h(
                'label',
                { className: 'dtr-field' },
                h(
                  'span',
                  null,
                  h('input', {
                    type: 'checkbox',
                    checked: execUnsb === true,
                    onChange: function (e: any) {
                      setExecUnsb(!!e.target.checked)
                    }
                  }),
                  ' ',
                  t('tickets.new.unsandboxed')
                ),
                h('small', { className: 'dtr-set-hint' }, t('tickets.new.unsandboxed.hint'))
              )
            : null,
          h(
            'label',
            { className: 'dtr-field' },
            h('span', null, t('tickets.new.body')),
            h('textarea', {
              className: 'dtr-input',
              rows: 3,
              value: newBody,
              onChange: function (e: any) {
                setNewBody(fieldValue(e))
              }
            })
          ),
          h(
            'div',
            { className: 'dtr-row-actions' },
            h(
              'button',
              {
                type: 'button',
                className: 'dtr-btn',
                disabled: busy,
                onClick: function () {
                  create(false)
                }
              },
              t('tickets.new.create')
            ),
            h(
              'button',
              {
                type: 'button',
                className: 'dtr-btn primary',
                disabled: busy,
                onClick: function () {
                  create(true)
                }
              },
              t('tickets.new.createRun')
            )
          )
        )
      ),
      selected
        ? h(
            'div',
            { className: 'dtr-card', style: { marginTop: '12px' } },
            detail
              ? h(
                  'div',
                  null,
                  h(
                    'div',
                    { className: 'dtr-detail-head' },
                    h('h3', null, detail.id),
                    h('span', { className: 'dtr-badge' }, t('tickets.state.' + detail.state))
                  ),
                  h(
                    'p',
                    { className: 'dtr-note' },
                    detail.platform + ':' + detail.project + (detail.number ? ' #' + detail.number : '') + ' · ' + detail.title
                  ),
                  flow
                    ? h(
                        'div',
                        { className: 'dtr-note' },
                        h(
                          'span',
                          { className: 'dtr-badge' },
                          t('tickets.flow.stage') +
                            ': ' +
                            (t('tickets.flow.stage.' + flow.stage) === 'tickets.flow.stage.' + flow.stage
                              ? flow.stage
                              : t('tickets.flow.stage.' + flow.stage))
                        )
                      )
                    : null,
                  detail.state === 'queued' && detail.requiresApproval && detail.approved !== true
                    ? h('div', { className: 'dtr-note', role: 'status' }, t('tickets.approval.pending'))
                    : null,
                  detail.state === 'queued'
                    ? h(
                        'div',
                        { className: 'dtr-row-actions' },
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'dtr-btn primary',
                            disabled: busy,
                            onClick: function () {
                              act('ticket/run', detail.id)
                            }
                          },
                          detail.requiresApproval && detail.approved !== true ? t('tickets.run.confirm') : t('tickets.run')
                        ),
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'dtr-btn danger',
                            disabled: busy,
                            onClick: function () {
                              act('ticket/cancel', detail.id)
                            }
                          },
                          t('tickets.cancel')
                        )
                      )
                    : null,
                  detail.state === 'running'
                    ? h(
                        'div',
                        { className: 'dtr-row-actions' },
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'dtr-btn danger',
                            disabled: busy,
                            onClick: function () {
                              act('ticket/cancel', detail.id)
                            }
                          },
                          t('tickets.cancel')
                        ),
                        h('span', { className: 'dtr-set-hint' }, t('tickets.run.hint'))
                      )
                    : null,
                  detail.state === 'failed' || detail.state === 'cancelled'
                    ? h(
                        'div',
                        { className: 'dtr-row-actions' },
                        h(
                          'button',
                          {
                            type: 'button',
                            className: 'dtr-btn primary',
                            disabled: busy,
                            onClick: function () {
                              act('ticket/retry', detail.id)
                            }
                          },
                          t('tickets.retry')
                        )
                      )
                    : null,
                  detail.state === 'running'
                    ? h(
                        'div',
                        { className: 'dtr-note' },
                        h('h4', null, t('tickets.message.title')),
                        h('textarea', {
                          className: 'dtr-input',
                          rows: 2,
                          placeholder: t('tickets.message.placeholder'),
                          value: steerText,
                          onChange: function (e: any) {
                            setSteerText(e.target.value)
                          }
                        }),
                        h(
                          'div',
                          { className: 'dtr-row-actions' },
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'dtr-btn primary',
                              disabled: busy || !steerText.trim(),
                              onClick: function () {
                                sendSteer(detail.id)
                              }
                            },
                            t('tickets.message.send')
                          ),
                          h('span', { className: 'dtr-set-hint' }, t('tickets.message.hint'))
                        )
                      )
                    : null,
                  detail.help
                    ? h(
                        'div',
                        { className: 'dtr-note' },
                        h('h4', null, t('tickets.detail.help')),
                        h('div', null, t('tickets.help.question') + ': ' + String(detail.help.question ?? '')),
                        detail.help.options && detail.help.options.length
                          ? h('div', null, t('tickets.help.options') + ': ' + detail.help.options.join(' / '))
                          : null,
                        h('div', null, t('tickets.help.blocking') + ': ' + (detail.help.blocking === false ? 'false' : 'true')),
                        detail.help.answer && detail.help.answer.text
                          ? h(
                              'div',
                              null,
                              t('tickets.help.answered') +
                                ': ' +
                                String(detail.help.answer.text).slice(0, 1000) +
                                ' (' +
                                String(detail.help.answer.by ?? '') +
                                ')'
                            )
                          : null
                      )
                    : null,
                  detail.state === 'waiting_input'
                    ? h(
                        'div',
                        { className: 'dtr-note' },
                        h('h4', null, t('tickets.help.title')),
                        h('p', { className: 'dtr-set-hint' }, t('tickets.help.waiting')),
                        h('textarea', {
                          className: 'dtr-input',
                          rows: 2,
                          placeholder: t('tickets.help.answerPlaceholder'),
                          value: answerText,
                          onChange: function (e: any) {
                            setAnswerText(e.target.value)
                          }
                        }),
                        h(
                          'div',
                          { className: 'dtr-row-actions' },
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'dtr-btn primary',
                              disabled: busy || !answerText.trim(),
                              onClick: function () {
                                sendAnswer(detail.id)
                              }
                            },
                            t('tickets.help.send')
                          ),
                          h(
                            'button',
                            {
                              type: 'button',
                              className: 'dtr-btn danger',
                              disabled: busy,
                              onClick: function () {
                                act('ticket/cancel', detail.id)
                              }
                            },
                            t('tickets.cancel')
                          )
                        )
                      )
                    : null,
                  detail.error ? h('div', { className: 'dtr-error', role: 'alert' }, detail.error) : null,
                  detail.warning ? h('div', { className: 'dtr-note' }, detail.warning) : null,
                  detail.summary
                    ? h(
                        'div',
                        null,
                        h('h4', null, t('tickets.detail.summary')),
                        h('pre', { className: 'dtr-pre' }, String(detail.summary).slice(0, 6000))
                      )
                    : null,
                  h(
                    'div',
                    { className: 'dtr-kv' },
                    detail.execution
                      ? h(
                          'div',
                          null,
                          t('tickets.detail.execution') +
                            ': ' +
                            (detail.execution.backend === 'anydev'
                              ? 'anydev' +
                                (detail.execution.envId ? ' · ' + detail.execution.envId : '') +
                                (detail.execution.execHandle ? ' · ' + detail.execution.execHandle : '') +
                                (detail.execution.envStatus
                                  ? ' · ' + t('tickets.detail.envStatus') + ': ' + detail.execution.envStatus
                                  : '') +
                                (detail.execution.expectedStopTime
                                  ? ' · ' + t('tickets.detail.stopTime') + ': ' + detail.execution.expectedStopTime
                                  : '')
                              : 'local')
                        )
                      : null,
                    detail.executionWarning
                      ? h('div', { className: 'dtr-note' }, t('tickets.detail.warning') + ': ' + detail.executionWarning)
                      : null,
                    detail.sessionId ? h('div', null, t('tickets.detail.session') + ': ' + detail.sessionId) : null,
                    detail.worktree && detail.worktree.branch
                      ? h('div', null, t('tickets.detail.branch') + ': ' + detail.worktree.branch)
                      : null,
                    detail.worktree && detail.worktree.path
                      ? h('div', null, t('tickets.detail.worktree') + ': ' + detail.worktree.path)
                      : null,
                    detail.prNumber ? h('div', null, t('tickets.detail.pr') + ': #' + detail.prNumber + ' ' + (detail.prUrl || '')) : null,
                    detail.commits != null ? h('div', null, t('tickets.detail.commits') + ': ' + detail.commits) : null,
                    detail.attempts != null ? h('div', null, t('tickets.detail.attempts') + ': ' + detail.attempts) : null,
                    detail.workerSandbox ? h('div', null, t('tickets.detail.sandbox') + ': ' + detail.workerSandbox) : null,
                    detail.verification
                      ? h(
                          'div',
                          null,
                          t('tickets.detail.verify') +
                            ': ' +
                            (detail.verification.ok ? t('tickets.detail.verify.ok') : t('tickets.detail.verify.failed')) +
                            ' · ' +
                            detail.verification.command +
                            (detail.verification.ok ? '' : ' · ' + String(detail.verification.reason ?? ''))
                        )
                      : null
                  ),
                  flow && flow.nextSteps && flow.nextSteps.length
                    ? h(
                        'div',
                        null,
                        h('h4', null, t('tickets.flow.next')),
                        h(
                          'ul',
                          { className: 'dtr-commits' },
                          flow.nextSteps.map(function (s: any, i: any) {
                            return h('li', { key: 'next-' + i }, h('span', { className: 'dtr-commit-subject' }, s))
                          })
                        )
                      )
                    : null,
                  flow && flow.readiness
                    ? h(
                        'div',
                        { className: 'dtr-note' },
                        t('tickets.flow.readiness') +
                          ': ' +
                          (flow.readiness.ready
                            ? flow.readiness.uncertain
                              ? t('pulls.readiness.readyWithUnknown')
                              : t('pulls.readiness.ready')
                            : t('pulls.readiness.notReady')) +
                          (flow.readiness.blockers.length ? ' · ' + flow.readiness.blockers.join(', ') : '')
                      )
                    : null,
                  detail.history && detail.history.length
                    ? h(
                        'div',
                        null,
                        h('h4', null, t('tickets.detail.history')),
                        h(
                          'ul',
                          { className: 'dtr-commits' },
                          detail.history.slice(-20).map(function (entry: any, index: any) {
                            return h(
                              'li',
                              { key: index },
                              h('span', { className: 'dtr-commit-subject' }, '[' + entry.state + '] ' + entry.note),
                              h('span', { className: 'dtr-commit-meta' }, String(entry.at).slice(0, 19).replace('T', ' '))
                            )
                          })
                        )
                      )
                    : null
                )
              : h(Empty, { loading: true }, t('loading'))
          )
        : h('div', { className: 'dtr-card', style: { marginTop: '12px' } }, h(Empty, { icon: 'inbox' }, t('tickets.select')))
    )
  )
}
