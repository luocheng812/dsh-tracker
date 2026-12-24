/** "What changed since I last looked" (#31): a read-only digest + local-only cursor mark. */
import { h, React } from '../h.ts'
import { api } from '../api.ts'
import { t } from '../i18n.ts'
import { ErrorBanner, shortTime } from '../components/common.ts'

export function ChangesStrip(props: any) {
  const tick = props.tick
  const dataHook = React.useState<any>(null)
  const data = dataHook[0]
  const setData = dataHook[1]
  const errorHook = React.useState<any>(null)
  const error = errorHook[0]
  const setError = errorHook[1]
  const busyHook = React.useState<any>(false)
  const busy = busyHook[0]
  const setBusy = busyHook[1]
  const noticeHook = React.useState<any>('')
  const notice = noticeHook[0]
  const setNotice = noticeHook[1]
  const seqRef = React.useRef<any>(0)

  const load = React.useCallback(function () {
    const seq = ++seqRef.current
    api('changes')
      .then(function (value: any) {
        if (seq !== seqRef.current) return
        setData(value)
        setError(null)
      })
      .catch(function (err: any) {
        if (seq === seqRef.current) setError(err)
      })
  }, [])

  React.useEffect(
    function () {
      load()
    },
    [tick, load]
  )

  function mark() {
    setBusy(true)
    setNotice('')
    let marks = ((data && data.platforms) || []).map(function (p: any) {
      return { platform: p.platform }
    })
    if (!marks.length) marks = [{ platform: 'github' }]
    Promise.all(
      marks.map(function (m: any) {
        return api('changes/mark', { method: 'POST', body: m })
      })
    )
      .then(function () {
        setBusy(false)
        setNotice(t('changes.marked'))
        load()
      })
      .catch(function (err: any) {
        setBusy(false)
        setError(err)
      })
  }

  if (error && !data) return h('div', { className: 'dtr-card', style: { marginBottom: '12px' } }, h(ErrorBanner, { error: error }))
  if (!data) return null
  return h(
    'div',
    { className: 'dtr-card dtr-changes', style: { marginBottom: '12px' } },
    h(
      'div',
      { className: 'dtr-lsec-head' },
      h('h3', null, t('changes.title')),
      h('button', { type: 'button', className: 'dtr-btn', onClick: mark, disabled: busy }, t('changes.mark'))
    ),
    data.firstRun
      ? h('p', { className: 'dtr-lzero' }, t('changes.firstRun'))
      : h(
          'div',
          null,
          h(
            'p',
            { className: 'dtr-lzero' },
            t('changes.since') +
              ' ' +
              String(data.since || '')
                .replace('T', ' ')
                .slice(0, 16) +
              ' · ' +
              (data.counts ? data.counts.total : 0) +
              ' ' +
              t('changes.items')
          ),
          !data.items || !data.items.length
            ? h('p', { className: 'dtr-lzero' }, t('changes.none'))
            : h(
                'div',
                { className: 'dtr-links' },
                data.items.map(function (item: any, i: any) {
                  const label = item.kind === 'pr' ? '!' + item.number : '#' + item.number
                  return h(
                    'a',
                    {
                      key: (item.platform || '') + '|' + (item.project || '') + '|' + item.number + '|' + i,
                      className: 'dtr-link-row',
                      href: item.url || '#',
                      target: '_blank',
                      rel: 'noreferrer'
                    },
                    h('span', { className: 'num' }, label),
                    h('span', { className: 'dtr-link-title' }, item.title || ''),
                    h('span', { className: 'dtr-lbadge muted' }, (item.platform || '') + ' ' + (item.project || '')),
                    h('span', { className: 'dtr-link-branch' }, shortTime(item.updatedAt))
                  )
                })
              )
        ),
    error ? h(ErrorBanner, { error: error }) : null,
    notice ? h('p', { className: 'dtr-lzero', role: 'status' }, notice) : null,
    h('p', { className: 'dtr-lzero' }, t('changes.readonly'))
  )
}
