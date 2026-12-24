/** Review tab: read-only cross-repo milestone progress (#33). */
import { h, React } from '../h.ts'
import { api } from '../api.ts'
import { t } from '../i18n.ts'
import { Glyph, Empty, ErrorBanner, PlatformBadge, Segmented } from '../components/common.ts'

export function MilestoneProgressView(props: any) {
  const tick = props.tick
  const stateHook = React.useState<any>('all')
  const state = stateHook[0]
  const setState = stateHook[1]
  const dataHook = React.useState<any>(null)
  const data = dataHook[0]
  const setData = dataHook[1]
  const loadingHook = React.useState<any>(true)
  const loading = loadingHook[0]
  const setLoading = loadingHook[1]
  const errorHook = React.useState<any>(null)
  const error = errorHook[0]
  const setError = errorHook[1]
  const seqRef = React.useRef<any>(0)

  const load = React.useCallback(
    function () {
      const seq = ++seqRef.current
      setLoading(true)
      setError(null)
      api('milestones/summary?state=' + state)
        .then(function (value: any) {
          if (seq !== seqRef.current) return
          setData(value)
          setLoading(false)
        })
        .catch(function (err: any) {
          if (seq !== seqRef.current) return
          setError(err)
          setLoading(false)
        })
    },
    [state]
  )

  React.useEffect(
    function () {
      load()
    },
    [tick, load]
  )

  if (loading && !data) return h('div', { className: 'dtr-card dtr-main' }, h(Empty, { loading: true }, t('review.loading')))
  if (error && !data) {
    return h(
      'div',
      { className: 'dtr-card dtr-main' },
      h(ErrorBanner, { error: error }),
      h('button', { type: 'button', className: 'dtr-btn', onClick: load }, t('refresh'))
    )
  }
  if (!data) return null
  const counts = data.counts || { open: 0, closed: 0, overdue: 0, total: 0 }
  const items = data.items || []
  const errors = data.errors || []
  return h(
    'div',
    { className: 'dtr-review' },
    h(
      'div',
      { className: 'dtr-card dtr-main', style: { marginBottom: '12px' } },
      h(
        'div',
        { className: 'dtr-lsec-head' },
        h('h3', null, t('review.title')),
        h(
          'span',
          { className: 'dtr-lcount' },
          t('review.counts') +
            ' ' +
            counts.total +
            ' · ' +
            t('milestones.open') +
            ' ' +
            counts.open +
            ' · ' +
            t('issues.closed') +
            ' ' +
            counts.closed +
            ' · ' +
            t('review.overdue') +
            ' ' +
            counts.overdue
        )
      ),
      h(
        'div',
        { className: 'dtr-toolbar' },
        h(Segmented, {
          options: [
            { value: 'all', label: t('milestones.all'), active: state === 'all' },
            { value: 'open', label: t('milestones.open'), active: state === 'open' },
            { value: 'closed', label: t('issues.closed'), active: state === 'closed' }
          ],
          onChange: setState
        }),
        h('span', { className: 'grow' }),
        h('button', { type: 'button', className: 'dtr-btn', onClick: load, disabled: loading }, h(Glyph, { name: 'refresh' }), t('refresh'))
      ),
      errors.length
        ? h(
            'div',
            { className: 'dtr-note', role: 'status' },
            errors
              .map(function (e: any) {
                return (e.platform || '') + (e.project ? ' ' + e.project : '') + ': ' + (e.code || 'error') + ' — ' + (e.message || '')
              })
              .join('; ')
          )
        : null,
      h('p', { className: 'dtr-lzero' }, t('review.readonly')),
      items.length === 0
        ? h(Empty, { icon: 'milestone' }, t('review.empty'))
        : h(
            'div',
            { className: 'dtr-links' },
            items.map(function (ms: any) {
              const pct = ms.percent === null ? 0 : ms.percent
              return h(
                'div',
                { key: ms.platform + '|' + ms.project + '|' + ms.number, className: 'dtr-ms-row' },
                h(
                  'div',
                  { className: 'dtr-ms-row-head' },
                  h(
                    'a',
                    { className: 'dtr-ms-row-title', href: ms.webUrl || '#', target: '_blank', rel: 'noreferrer' },
                    ms.project + ' #' + ms.number + ' ' + ms.title
                  ),
                  h(PlatformBadge, { platform: ms.platform }),
                  h('span', { className: 'dtr-lbadge muted' }, ms.state === 'open' ? t('milestones.open') : t('issues.closed')),
                  ms.overdue ? h('span', { className: 'dtr-lbadge dirty' }, t('review.overdue')) : null,
                  ms.dueOn
                    ? h('span', { className: 'dtr-link-branch' }, t('milestones.due.short') + ' ' + String(ms.dueOn).slice(0, 10))
                    : null
                ),
                h('div', { className: 'dtr-bar', role: 'progressbar', 'aria-valuenow': pct }, h('span', { style: { width: pct + '%' } })),
                h(
                  'div',
                  { className: 'dtr-ms-row-meta' },
                  (ms.closedIssues === null ? '?' : ms.closedIssues) +
                    '/' +
                    (ms.total === null ? '?' : ms.total) +
                    ' · ' +
                    (ms.percent === null ? '?' : ms.percent + '%')
                )
              )
            })
          )
    )
  )
}
