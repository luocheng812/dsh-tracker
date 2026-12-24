/** Read-only cross-repo inbox (#26): assigned to me / review requested / my PR CI failing. */
import { h, React } from '../h.ts'
import { api } from '../api.ts'
import { t } from '../i18n.ts'
import { Glyph, Empty, ErrorBanner, PlatformBadge, shortTime } from '../components/common.ts'
import { ChangesStrip } from './ChangesStrip.ts'

const INBOX_BUCKETS = [
  { key: 'assigned', label: 'inbox.bucket.assigned', icon: 'inbox' },
  { key: 'reviewRequested', label: 'inbox.bucket.reviewRequested', icon: 'review' },
  { key: 'ciFailing', label: 'inbox.bucket.ciFailing', icon: 'check' }
]

export function InboxView(props: any) {
  const tick = props.tick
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

  const load = React.useCallback(function () {
    const seq = ++seqRef.current
    setLoading(true)
    setError(null)
    api('inbox')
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
  }, [])

  React.useEffect(
    function () {
      load()
    },
    [tick, load]
  )

  if (loading && !data) return h('div', { className: 'dtr-card dtr-main' }, h(Empty, { loading: true }, t('inbox.loading')))
  if (error && !data) {
    return h(
      'div',
      { className: 'dtr-card dtr-main' },
      h(ErrorBanner, { error: error }),
      h('button', { type: 'button', className: 'dtr-btn', onClick: load }, h(Glyph, { name: 'refresh' }), t('refresh'))
    )
  }
  const counts = (data && data.counts) || { assigned: 0, reviewRequested: 0, ciFailing: 0, total: 0 }
  const buckets = (data && data.buckets) || {}
  const errors = (data && data.errors) || []

  return h(
    'div',
    { className: 'dtr-inbox' },
    h(ChangesStrip, { tick: tick }),
    h('div', { className: 'dtr-note' }, t('inbox.readonly')),
    errors.length
      ? h(
          'div',
          { className: 'dtr-note' },
          errors
            .map(function (e: any) {
              return (e.platform || '') + ' · ' + e.bucket + ': ' + e.message
            })
            .join('; ')
        )
      : null,
    INBOX_BUCKETS.map(function (bucket: any) {
      const items = buckets[bucket.key] || []
      return h(
        'div',
        { key: bucket.key, className: 'dtr-card', style: { marginBottom: '12px' } },
        h('h3', null, h(Glyph, { name: bucket.icon }), ' ' + t(bucket.label) + ' (' + (counts[bucket.key] || 0) + ')'),
        items.length === 0
          ? h(Empty, { icon: 'inbox' }, t('inbox.empty'))
          : h(
              'div',
              { className: 'dtr-repos' },
              items.map(function (item: any, i: any) {
                const label = item.kind === 'pr' ? '!' + item.number : '#' + item.number
                const key = item.platform + '|' + item.project + '|' + item.number + '|' + i
                return h(
                  'a',
                  { key: key, className: 'dtr-row dtr-inbox-row', href: item.url || '#', target: '_blank', rel: 'noreferrer' },
                  h('span', { className: 'num' }, label),
                  h(
                    'span',
                    { className: 'dtr-inbox-body' },
                    h('span', { className: 'title' }, item.title),
                    h(
                      'span',
                      { className: 'meta' },
                      h(PlatformBadge, { platform: item.platform }),
                      h('span', null, item.project),
                      item.isDraft ? h('span', { className: 'dtr-tag' }, t('inbox.draft')) : null,
                      item.author && item.author.login ? h('span', { className: 'dtr-author' }, item.author.login) : null,
                      item.updatedAt ? h('span', { className: 'dtr-time' }, shortTime(item.updatedAt)) : null
                    )
                  )
                )
              })
            )
      )
    })
  )
}
