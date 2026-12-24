/** Milestones tab: list with progress, create/edit form, delete. */
import { h, React } from '../h.ts'
import { api, withParams } from '../api.ts'
import { t } from '../i18n.ts'
import { Glyph, Empty, StateMark, ErrorBanner, Segmented, milestoneDueRequired, shortTime, fieldValue } from '../components/common.ts'

export function MilestonesView(props: any) {
  const project = props.project
  const platform = project.platform
  const path = project.path
  const caps = props.caps
  const dueRequired = milestoneDueRequired(caps)
  const stateHook = React.useState<any>('open')
  const state = stateHook[0]
  const setState = stateHook[1]
  const listHook = React.useState<any>(null)
  const list = listHook[0]
  const setList = listHook[1]
  const errorHook = React.useState<any>(null)
  const error = errorHook[0]
  const setError = errorHook[1]
  const busyHook = React.useState<any>(false)
  const busy = busyHook[0]
  const setBusy = busyHook[1]
  const showFormHook = React.useState<any>(false)
  const showForm = showFormHook[0]
  const setShowForm = showFormHook[1]
  const draftHook = React.useState<any>({ title: '', due: '', description: '' })
  const draft = draftHook[0]
  const setDraft = draftHook[1]
  const editingHook = React.useState<any>(null)
  const editingId = editingHook[0]
  const setEditingId = editingHook[1]
  const editHook = React.useState<any>({ title: '', due: '', description: '', state: 'open' })
  const editDraft = editHook[0]
  const setEditDraft = editHook[1]

  const load = React.useCallback(
    function () {
      setBusy(true)
      setError(null)
      api(withParams('milestones', { platform: platform, project: path, state: state }))
        .then(function (result: any) {
          setList(result.items)
          setBusy(false)
        })
        .catch(function (err: any) {
          setError(err)
          setBusy(false)
        })
    },
    [platform, path, state]
  )
  React.useEffect(
    function () {
      load()
    },
    [load]
  )
  React.useEffect(
    function () {
      setEditingId(null)
      setShowForm(false)
    },
    [platform, path]
  )

  function create() {
    if (!draft.title.trim()) {
      setError(new Error(t('milestones.title') + ' ' + t('error')))
      return
    }
    if (dueRequired && !draft.due.trim()) {
      setError(new Error(t('milestones.required.due')))
      return
    }
    setBusy(true)
    setError(null)
    api('milestone/create', {
      method: 'POST',
      body: {
        platform: platform,
        project: path,
        title: draft.title.trim(),
        dueOn: draft.due.trim() || undefined,
        description: draft.description
      }
    })
      .then(function () {
        setDraft({ title: '', due: '', description: '' })
        setShowForm(false)
        setBusy(false)
        load()
      })
      .catch(function (err: any) {
        setError(err)
        setBusy(false)
      })
  }

  function startEdit(ms: any) {
    setEditingId(ms.number)
    setShowForm(false)
    setEditDraft({
      title: ms.title || '',
      due: ms.dueOn ? String(ms.dueOn).slice(0, 10) : '',
      description: ms.description || '',
      state: ms.state || 'open'
    })
    setError(null)
  }

  function saveEdit() {
    if (editingId === null) return
    if (!editDraft.title.trim()) {
      setError(new Error(t('milestones.title') + ' ' + t('error')))
      return
    }
    if (dueRequired && !editDraft.due.trim()) {
      setError(new Error(t('milestones.required.due')))
      return
    }
    setBusy(true)
    setError(null)
    api('milestone/update', {
      method: 'POST',
      body: {
        platform: platform,
        project: path,
        number: editingId,
        patch: {
          title: editDraft.title.trim(),
          dueOn: editDraft.due.trim() || (dueRequired ? undefined : null),
          description: editDraft.description,
          state: editDraft.state
        }
      }
    })
      .then(function () {
        setEditingId(null)
        setBusy(false)
        load()
      })
      .catch(function (err: any) {
        setError(err)
        setBusy(false)
      })
  }

  function remove(ms: any) {
    if (typeof window !== 'undefined' && window.confirm && !window.confirm(t('milestones.confirm') + ' ' + ms.title)) return
    setBusy(true)
    setError(null)
    api('milestone/delete', { method: 'POST', body: { platform: platform, project: path, number: ms.number } })
      .then(function () {
        setBusy(false)
        load()
      })
      .catch(function (err: any) {
        setError(err)
        setBusy(false)
      })
  }

  return h(
    'div',
    null,
    h(
      'div',
      { className: 'dtr-toolbar' },
      h(Segmented, {
        options: [
          { value: 'open', label: t('milestones.open'), active: state === 'open' },
          { value: 'all', label: t('milestones.all'), active: state === 'all' }
        ],
        onChange: setState
      }),
      h('span', { className: 'grow' }),
      h('button', { type: 'button', className: 'dtr-btn', onClick: load, disabled: busy }, h(Glyph, { name: 'refresh' }), t('refresh')),
      props.writeEnabled
        ? h(
            'button',
            {
              type: 'button',
              className: 'dtr-btn primary',
              onClick: function () {
                setShowForm(!showForm)
              }
            },
            h(Glyph, { name: 'plus' }),
            t('milestones.new')
          )
        : null
    ),
    h(ErrorBanner, { error: error }),
    showForm && props.writeEnabled
      ? h(
          'div',
          { className: 'dtr-form' },
          h(
            'div',
            { className: 'dtr-field' },
            h('label', null, t('milestones.title') + ' *'),
            h('input', {
              className: 'dtr-input',
              value: draft.title,
              onChange: function (e: any) {
                setDraft(function (prev: any) {
                  return Object.assign({}, prev, { title: fieldValue(e) })
                })
              }
            })
          ),
          h(
            'div',
            { className: 'dtr-field' },
            h('label', null, t('milestones.due') + (dueRequired ? ' *' : '')),
            h('input', {
              className: 'dtr-input',
              type: 'date',
              value: draft.due,
              onChange: function (e: any) {
                setDraft(function (prev: any) {
                  return Object.assign({}, prev, { due: fieldValue(e) })
                })
              }
            })
          ),
          h(
            'div',
            { className: 'dtr-field' },
            h('label', null, t('milestones.description')),
            h('textarea', {
              className: 'dtr-textarea',
              value: draft.description,
              onChange: function (e: any) {
                setDraft(function (prev: any) {
                  return Object.assign({}, prev, { description: fieldValue(e) })
                })
              }
            })
          ),
          h(
            'div',
            { className: 'dtr-row-actions' },
            h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy, onClick: create }, t('milestones.create')),
            h(
              'button',
              {
                type: 'button',
                className: 'dtr-btn',
                onClick: function () {
                  setShowForm(false)
                }
              },
              t('cancel')
            )
          )
        )
      : null,
    editingId !== null && props.writeEnabled
      ? h(
          'div',
          { className: 'dtr-form' },
          h('h3', { style: { margin: '0 0 8px', fontSize: '13px' } }, t('milestones.edit')),
          h(
            'div',
            { className: 'dtr-field' },
            h('label', null, t('milestones.title') + ' *'),
            h('input', {
              className: 'dtr-input',
              value: editDraft.title,
              onChange: function (e: any) {
                setEditDraft(function (prev: any) {
                  return Object.assign({}, prev, { title: fieldValue(e) })
                })
              }
            })
          ),
          h(
            'div',
            { className: 'dtr-field' },
            h('label', null, t('milestones.due') + (dueRequired ? ' *' : '')),
            h('input', {
              className: 'dtr-input',
              type: 'date',
              value: editDraft.due,
              onChange: function (e: any) {
                setEditDraft(function (prev: any) {
                  return Object.assign({}, prev, { due: fieldValue(e) })
                })
              }
            })
          ),
          h(
            'div',
            { className: 'dtr-field' },
            h('label', null, t('milestones.description')),
            h('textarea', {
              className: 'dtr-textarea',
              value: editDraft.description,
              onChange: function (e: any) {
                setEditDraft(function (prev: any) {
                  return Object.assign({}, prev, { description: fieldValue(e) })
                })
              }
            })
          ),
          h(
            'div',
            { className: 'dtr-field' },
            h('label', null, t('milestones.state')),
            h(
              'select',
              {
                className: 'dtr-select',
                value: editDraft.state,
                onChange: function (e: any) {
                  setEditDraft(function (prev: any) {
                    return Object.assign({}, prev, { state: fieldValue(e) })
                  })
                }
              },
              h('option', { value: 'open' }, t('milestones.open')),
              h('option', { value: 'closed' }, t('issues.closed'))
            )
          ),
          h(
            'div',
            { className: 'dtr-row-actions' },
            h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy, onClick: saveEdit }, t('save')),
            h(
              'button',
              {
                type: 'button',
                className: 'dtr-btn',
                onClick: function () {
                  setEditingId(null)
                }
              },
              t('cancel')
            )
          )
        )
      : null,
    list && list.length === 0 ? h(Empty, { icon: 'milestone' }, t('milestones.empty')) : null,
    list
      ? h(
          'div',
          { className: 'dtr-list dtr-ms-list' },
          list.map(function (ms: any) {
            const total = (ms.openIssues || 0) + (ms.closedIssues || 0)
            const pct = total > 0 ? Math.round((ms.closedIssues / total) * 100) : 0
            return h(
              'div',
              { key: ms.id, className: 'dtr-card dtr-ms-card' },
              h(
                'div',
                { className: 'dtr-ms-body' },
                h(
                  'div',
                  { className: 'dtr-ms-head' },
                  h('div', { className: 'dtr-ms-icon', 'aria-hidden': 'true' }, h(Glyph, { name: 'milestone', size: 16 })),
                  h('div', { className: 'dtr-ms-title' }, ms.title),
                  h(StateMark, { state: ms.state }, t('issues.state.' + ms.state) || ms.state)
                ),
                ms.description ? h('div', { className: 'dtr-ms-desc' }, ms.description) : null,
                h(
                  'div',
                  { className: 'dtr-kv dtr-ms-meta' },
                  ms.dueOn
                    ? h(
                        'span',
                        { className: 'dtr-due' },
                        h(Glyph, { name: 'milestone', size: 12 }),
                        t('milestones.due.short') + ' ' + shortTime(ms.dueOn)
                      )
                    : null,
                  h(
                    'span',
                    { className: 'dtr-progress-label' },
                    t('milestones.progress') + ' ' + (ms.closedIssues || 0) + '/' + total + ' · ' + pct + '%'
                  )
                ),
                h('div', { className: 'dtr-bar', role: 'progressbar', 'aria-valuenow': pct }, h('span', { style: { width: pct + '%' } }))
              ),
              props.writeEnabled
                ? h(
                    'div',
                    { className: 'dtr-row-actions', style: { margin: 0 } },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dtr-btn',
                        disabled: busy,
                        onClick: function () {
                          startEdit(ms)
                        }
                      },
                      t('edit')
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dtr-btn danger',
                        disabled: busy,
                        onClick: function () {
                          remove(ms)
                        }
                      },
                      t('milestones.delete')
                    )
                  )
                : null
            )
          })
        )
      : null
  )
}
