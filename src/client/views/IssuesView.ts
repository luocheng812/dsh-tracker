/** Issues tab: paged list, search, create, detail, edit, comments. */
import { h, React } from '../h.ts'
import { api, withParams } from '../api.ts'
import { t, stateLabel } from '../i18n.ts'
import {
  Glyph,
  Empty,
  StateMark,
  ErrorBanner,
  PlatformBadge,
  Segmented,
  Pager,
  Comments,
  shortTime,
  fieldValue
} from '../components/common.ts'

export function IssuesView(props: any) {
  const project = props.project
  const platform = project.platform
  const path = project.path
  const caps = props.caps
  const stateHook = React.useState<any>('open')
  const state = stateHook[0]
  const setState = stateHook[1]
  const pageHook = React.useState<any>(1)
  const page = pageHook[0]
  const setPage = pageHook[1]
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
  const draftHook = React.useState<any>({ title: '', body: '', labels: '', assignee: '', milestone: '' })
  const draft = draftHook[0]
  const setDraft = draftHook[1]
  const selectedHook = React.useState<any>(null)
  const selected = selectedHook[0]
  const setSelected = selectedHook[1]
  const detailHook = React.useState<any>(null)
  const detail = detailHook[0]
  const setDetail = detailHook[1]
  const commentHook = React.useState<any>('')
  const comment = commentHook[0]
  const setComment = commentHook[1]
  const searchHook = React.useState<any>('')
  const search = searchHook[0]
  const setSearch = searchHook[1]
  const queryHook = React.useState<any>('')
  const query = queryHook[0]
  const setQuery = queryHook[1]
  const editingHook = React.useState<any>(false)
  const editing = editingHook[0]
  const setEditing = editingHook[1]
  const editHook = React.useState<any>({ title: '', body: '', state: 'open', labels: '', assignee: '', milestone: '' })
  const editDraft = editHook[0]
  const setEditDraft = editHook[1]
  const reloadHook = React.useState<any>(0)
  const reloadToken = reloadHook[0]
  const setReloadToken = reloadHook[1]

  const loadSeq = React.useRef<any>(0)
  const load = React.useCallback(
    function () {
      const seq = ++loadSeq.current
      setBusy(true)
      setError(null)
      api(withParams('issues', { platform: platform, project: path, state: state, q: query, page: page, limit: 25 }))
        .then(function (result: any) {
          if (seq !== loadSeq.current) return
          setList(result)
          setBusy(false)
        })
        .catch(function (err: any) {
          if (seq !== loadSeq.current) return
          setError(err)
          setBusy(false)
        })
    },
    [platform, path, state, query, page]
  )

  React.useEffect(
    function () {
      load()
    },
    [load]
  )
  React.useEffect(
    function () {
      setSelected(null)
      setDetail(null)
      setEditing(false)
      setPage(1)
    },
    [platform, path]
  )

  const openSeq = React.useRef<any>(0)
  function openIssue(issue: any) {
    const seq = ++openSeq.current
    setSelected(issue.number)
    setDetail(null)
    setEditing(false)
    setError(null)
    setReloadToken(function (n: any) {
      return n + 1
    })
    api(withParams('issue', { platform: platform, project: path, number: issue.number }))
      .then(function (full: any) {
        if (seq === openSeq.current) setDetail(full)
      })
      .catch(function (err: any) {
        if (seq === openSeq.current) setError(err)
      })
  }

  function splitList(value: any) {
    return String(value || '')
      .split(',')
      .map(function (s: any) {
        return s.trim()
      })
      .filter(Boolean)
  }

  function submitCreate() {
    if (!draft.title.trim()) {
      setError(new Error(t('issues.title') + ' ' + t('error')))
      return
    }
    setBusy(true)
    setError(null)
    const payload = {
      platform: platform,
      project: path,
      title: draft.title.trim(),
      body: draft.body,
      labels: draft.labels ? splitList(draft.labels) : undefined,
      assignee: draft.assignee.trim() || undefined,
      milestone: draft.milestone.trim() ? Number(draft.milestone.trim()) : undefined
    }
    api('issue/create', { method: 'POST', body: payload })
      .then(function () {
        setDraft({ title: '', body: '', labels: '', assignee: '', milestone: '' })
        setShowForm(false)
        setBusy(false)
        load()
      })
      .catch(function (err: any) {
        setError(err)
        setBusy(false)
      })
  }

  function startEdit() {
    if (!detail) return
    setEditDraft({
      title: detail.title || '',
      body: detail.body || '',
      state: detail.state || 'open',
      labels: (detail.labels || [])
        .map(function (l: any) {
          return l.name
        })
        .join(', '),
      assignee: (detail.assignees || [])
        .map(function (a: any) {
          return a.login
        })
        .join(', '),
      milestone: detail.milestone ? String(detail.milestone.number) : ''
    })
    setEditing(true)
    setError(null)
  }

  function submitEdit() {
    if (!selected) return
    if (!editDraft.title.trim()) {
      setError(new Error(t('issues.title') + ' ' + t('error')))
      return
    }
    setBusy(true)
    setError(null)
    const patch = {
      title: editDraft.title.trim(),
      body: editDraft.body,
      state: editDraft.state,
      labels: splitList(editDraft.labels),
      assignee: editDraft.assignee.trim(),
      milestone: editDraft.milestone.trim() ? Number(editDraft.milestone.trim()) : null
    }
    api('issue/update', { method: 'POST', body: { platform: platform, project: path, number: selected, patch: patch } })
      .then(function (value: any) {
        setDetail(value)
        setEditing(false)
        setBusy(false)
        load()
      })
      .catch(function (err: any) {
        setError(err)
        setBusy(false)
      })
  }

  function submitComment() {
    if (!comment.trim() || selected === null) return
    setBusy(true)
    setError(null)
    api('issue/comment', { method: 'POST', body: { platform: platform, project: path, number: selected, body: comment } })
      .then(function () {
        setComment('')
        setBusy(false)
        setReloadToken(function (n: any) {
          return n + 1
        })
        if (selected !== null) openIssue({ number: selected })
      })
      .catch(function (err: any) {
        setError(err)
        setBusy(false)
      })
  }

  if (selected !== null) {
    const issue =
      detail ||
      (list &&
        list.items.find(function (i: any) {
          return i.number === selected
        })) ||
      null
    return h(
      'div',
      { className: 'dtr-detail dtr-issue-detail' },
      h(
        'div',
        { className: 'dtr-detail-head' },
        h(
          'button',
          {
            type: 'button',
            className: 'dtr-btn',
            onClick: function () {
              setSelected(null)
              setDetail(null)
              setEditing(false)
              setError(null)
            }
          },
          h(Glyph, { name: 'back' }),
          t('issues.detail')
        ),
        issue ? h(PlatformBadge, { platform: platform }) : null,
        issue ? h(StateMark, { state: issue.state }, t('issues.state.' + issue.state) || issue.state) : null
      ),
      h(ErrorBanner, { error: error }),
      issue
        ? h('div', { className: 'dtr-detail-title' }, '#' + issue.number + ' ' + issue.title)
        : h(Empty, { loading: true }, t('loading')),
      issue
        ? h(
            'div',
            { className: 'dtr-kv' },
            issue.author ? h('span', null, issue.author.login) : null,
            issue.createdAt ? h('span', null, shortTime(issue.createdAt)) : null,
            issue.milestone ? h('span', null, t('issues.milestone.label') + ' ' + issue.milestone.title) : null,
            typeof issue.commentCount === 'number' ? h('span', null, t('comments') + ': ' + issue.commentCount) : null,
            (issue.labels || []).map(function (l: any, i: any) {
              return h('span', { key: i, className: 'dtr-chip' }, l.name)
            }),
            issue.webUrl
              ? h(
                  'a',
                  { href: issue.webUrl, target: '_blank', rel: 'noreferrer', 'aria-label': 'GitHub / Gitee ↗' },
                  h(Glyph, { name: 'external', size: 14 })
                )
              : null
          )
        : null,
      issue && issue.body ? h('div', { className: 'dtr-prose' }, issue.body) : null,
      props.writeEnabled && issue && !editing
        ? h(
            'div',
            { className: 'dtr-row-actions' },
            h('button', { type: 'button', className: 'dtr-btn', onClick: startEdit, disabled: busy }, t('edit'))
          )
        : null,
      editing
        ? h(
            'div',
            { className: 'dtr-form' },
            h('h3', { style: { margin: '0 0 8px', fontSize: '13px' } }, t('issues.edit')),
            h(
              'div',
              { className: 'dtr-field' },
              h('label', null, t('issues.title') + ' *'),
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
              h('label', null, t('issues.body')),
              h('textarea', {
                className: 'dtr-textarea',
                value: editDraft.body,
                onChange: function (e: any) {
                  setEditDraft(function (prev: any) {
                    return Object.assign({}, prev, { body: fieldValue(e) })
                  })
                }
              })
            ),
            h(
              'div',
              { className: 'dtr-field' },
              h('label', null, t('issues.state.open') + ' / ' + t('issues.state.closed')),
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
                h('option', { value: 'open' }, t('issues.state.open')),
                issue && issue.rawState === 'progressing' ? h('option', { value: 'progressing' }, t('issues.state.progressing')) : null,
                h('option', { value: 'closed' }, t('issues.state.closed'))
              )
            ),
            h(
              'div',
              { className: 'dtr-field' },
              h('label', null, t('issues.labels')),
              h('input', {
                className: 'dtr-input',
                value: editDraft.labels,
                onChange: function (e: any) {
                  setEditDraft(function (prev: any) {
                    return Object.assign({}, prev, { labels: fieldValue(e) })
                  })
                }
              })
            ),
            h(
              'div',
              { className: 'dtr-field' },
              h('label', null, t('issues.assignee')),
              h('input', {
                className: 'dtr-input',
                value: editDraft.assignee,
                onChange: function (e: any) {
                  setEditDraft(function (prev: any) {
                    return Object.assign({}, prev, { assignee: fieldValue(e) })
                  })
                }
              })
            ),
            h(
              'div',
              { className: 'dtr-field' },
              h('label', null, t('issues.milestone')),
              h('input', {
                className: 'dtr-input',
                value: editDraft.milestone,
                onChange: function (e: any) {
                  setEditDraft(function (prev: any) {
                    return Object.assign({}, prev, { milestone: fieldValue(e) })
                  })
                }
              })
            ),
            h(
              'div',
              { className: 'dtr-row-actions' },
              h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy, onClick: submitEdit }, t('save')),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dtr-btn',
                  onClick: function () {
                    setEditing(false)
                  }
                },
                t('cancel')
              )
            )
          )
        : null,
      h(Comments, {
        platform: platform,
        project: path,
        kind: 'issue',
        number: selected,
        caps: caps,
        count: issue ? issue.commentCount : null,
        reloadToken: reloadToken
      }),
      props.writeEnabled
        ? h(
            'div',
            { className: 'dtr-comment-box' },
            h(
              'div',
              { className: 'dtr-field' },
              h('label', null, t('issues.comment')),
              h('textarea', {
                className: 'dtr-textarea',
                placeholder: t('issues.comment.placeholder'),
                value: comment,
                onChange: function (e: any) {
                  setComment(fieldValue(e))
                }
              })
            ),
            h(
              'div',
              { className: 'dtr-row-actions' },
              h(
                'button',
                { type: 'button', className: 'dtr-btn primary', disabled: busy || !comment.trim(), onClick: submitComment },
                t('issues.comment.send')
              )
            )
          )
        : h('div', { className: 'dtr-note' }, t('write.disabled'))
    )
  }

  return h(
    'div',
    null,
    h(
      'div',
      { className: 'dtr-toolbar' },
      h(Segmented, {
        options: [
          { value: 'open', label: t('issues.open'), active: state === 'open' },
          { value: 'all', label: t('issues.all'), active: state === 'all' }
        ],
        onChange: function (v: any) {
          setState(v)
          setPage(1)
        }
      }),
      h('input', {
        className: 'dtr-input',
        style: { maxWidth: '240px' },
        placeholder: t('issues.search'),
        value: search,
        onChange: function (e: any) {
          setSearch(fieldValue(e))
        },
        onKeyDown: function (e: any) {
          if (e.key === 'Enter') {
            setQuery(search.trim())
            setPage(1)
          }
        }
      }),
      h(
        'button',
        {
          type: 'button',
          className: 'dtr-btn',
          disabled: busy,
          onClick: function () {
            setQuery(search.trim())
            setPage(1)
          }
        },
        h(Glyph, { name: 'search' }),
        t('search')
      ),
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
            t('issues.new')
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
            h('label', null, t('issues.title') + ' *'),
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
            h('label', null, t('issues.body')),
            h('textarea', {
              className: 'dtr-textarea',
              value: draft.body,
              onChange: function (e: any) {
                setDraft(function (prev: any) {
                  return Object.assign({}, prev, { body: fieldValue(e) })
                })
              }
            })
          ),
          h(
            'div',
            { className: 'dtr-field' },
            h('label', null, t('issues.labels')),
            h('input', {
              className: 'dtr-input',
              value: draft.labels,
              onChange: function (e: any) {
                setDraft(function (prev: any) {
                  return Object.assign({}, prev, { labels: fieldValue(e) })
                })
              }
            })
          ),
          h(
            'div',
            { className: 'dtr-field' },
            h('label', null, t('issues.assignee')),
            h('input', {
              className: 'dtr-input',
              value: draft.assignee,
              onChange: function (e: any) {
                setDraft(function (prev: any) {
                  return Object.assign({}, prev, { assignee: fieldValue(e) })
                })
              }
            })
          ),
          h(
            'div',
            { className: 'dtr-field' },
            h('label', null, t('issues.milestone')),
            h('input', {
              className: 'dtr-input',
              value: draft.milestone,
              onChange: function (e: any) {
                setDraft(function (prev: any) {
                  return Object.assign({}, prev, { milestone: fieldValue(e) })
                })
              }
            })
          ),
          h(
            'div',
            { className: 'dtr-row-actions' },
            h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy, onClick: submitCreate }, t('issues.create')),
            h(
              'button',
              {
                type: 'button',
                className: 'dtr-btn',
                onClick: function () {
                  setShowForm(false)
                }
              },
              t('issues.cancel')
            )
          )
        )
      : null,
    list && list.items.length === 0 ? h(Empty, { icon: 'issue' }, t('issues.empty')) : null,
    list
      ? h(
          'div',
          { className: 'dtr-list' },
          list.items.map(function (item: any) {
            return h(
              'button',
              {
                key: item.id,
                type: 'button',
                className: 'dtr-row',
                onClick: function () {
                  openIssue(item)
                }
              },
              h('span', { className: 'num' }, '#' + item.number),
              h(
                'span',
                { style: { flex: '1 1 auto', minWidth: 0 } },
                h('div', { className: 'title' }, item.title),
                h(
                  'div',
                  { className: 'meta' },
                  h(StateMark, { state: item.state }, stateLabel(item.state)),
                  item.author ? h('span', { className: 'dtr-author' }, item.author.login) : null,
                  item.milestone
                    ? h('span', { className: 'dtr-milestone' }, h(Glyph, { name: 'milestone', size: 12 }), item.milestone.title)
                    : null,
                  typeof item.commentCount === 'number'
                    ? h('span', { className: 'dtr-count' }, h(Glyph, { name: 'comment', size: 12 }), item.commentCount)
                    : null,
                  item.labels.length
                    ? h(
                        'span',
                        { className: 'dtr-tags' },
                        item.labels.map(function (l: any, i: any) {
                          return h('span', { key: i, className: 'dtr-tag' }, l.name)
                        })
                      )
                    : null,
                  h('span', { className: 'dtr-time' }, shortTime(item.updatedAt))
                )
              )
            )
          })
        )
      : null,
    list
      ? h(Pager, {
          page: { number: page, nextPage: list.page && list.page.nextPage, total: list.page && list.page.total },
          onPage: setPage,
          busy: busy
        })
      : null
  )
}
