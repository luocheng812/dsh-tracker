/** Weekly / standup digest (#34): read-only Markdown preview + copy. */
import { h, React } from '../h.ts'
import { api } from '../api.ts'
import { t } from '../i18n.ts'
import { Glyph, Empty, ErrorBanner, Segmented } from '../components/common.ts'
import { copyLocalPath } from '../components/common.ts'

export function WeeklyDigestView(props: any) {
  const tick = props.tick
  const daysHook = React.useState<any>(7)
  const days = daysHook[0]
  const setDays = daysHook[1]
  const dataHook = React.useState<any>(null)
  const data = dataHook[0]
  const setData = dataHook[1]
  const loadingHook = React.useState<any>(false)
  const loading = loadingHook[0]
  const setLoading = loadingHook[1]
  const errorHook = React.useState<any>(null)
  const error = errorHook[0]
  const setError = errorHook[1]
  const noticeHook = React.useState<any>('')
  const notice = noticeHook[0]
  const setNotice = noticeHook[1]
  const seqRef = React.useRef<any>(0)

  const load = React.useCallback(
    function () {
      const seq = ++seqRef.current
      setLoading(true)
      setError(null)
      api('digest?days=' + days)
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
    [days]
  )

  React.useEffect(
    function () {
      load()
    },
    [tick, load]
  )

  function copy() {
    if (!data) return
    copyLocalPath(data.markdown || dataDigestMarkdown(data)).then(function (ok: any) {
      setNotice(ok ? t('digest.copied') : t('digest.copyFailed'))
    })
  }

  function dataDigestMarkdown(value: any) {
    const v = value || {}
    const lines = ['# 周报 / 站会摘要 (' + v.since + ' → ' + v.until + ', ' + v.days + ' 天)', '']
    const labels: Record<string, string> = {
      merged: '已合并 PR',
      closedIssues: '已关闭 issue',
      openedPullRequests: '新建 PR',
      openedIssues: '新建 issue'
    }
    const counts = v.counts || {}
    ;['merged', 'closedIssues', 'openedPullRequests', 'openedIssues'].forEach(function (key: any) {
      lines.push('## ' + labels[key] + ' (' + (counts[key] || 0) + ')')
      const list = (v.sections && v.sections[key]) || []
      if (!list.length) lines.push('- （无）')
      list.forEach(function (item: any) {
        const label = item.kind === 'pr' ? '!' + item.number : '#' + item.number
        lines.push(
          '- ' +
            (item.platform ? item.platform + ':' : '') +
            (item.project || '?') +
            ' ' +
            label +
            ' ' +
            item.title +
            (item.url ? ' · ' + item.url : '')
        )
      })
      lines.push('')
    })
    return lines.join('\n')
  }

  const markdown = data ? data.markdown || dataDigestMarkdown(data) : ''
  return h(
    'div',
    { className: 'dtr-card dtr-main dtr-digest', style: { marginBottom: '12px' } },
    h('div', { className: 'dtr-lsec-head' }, h('h3', null, t('digest.title'))),
    h(
      'div',
      { className: 'dtr-toolbar' },
      h(Segmented, {
        options: [
          { value: 7, label: '7 ' + t('digest.days') },
          { value: 14, label: '14 ' + t('digest.days') },
          { value: 30, label: '30 ' + t('digest.days') }
        ],
        onChange: function (v: any) {
          setDays(Number(v))
        }
      }),
      h('span', { className: 'grow' }),
      h('button', { type: 'button', className: 'dtr-btn', onClick: load, disabled: loading }, h(Glyph, { name: 'refresh' }), t('refresh')),
      h('button', { type: 'button', className: 'dtr-btn', onClick: copy, disabled: !data }, t('digest.copy'))
    ),
    h('p', { className: 'dtr-lzero' }, t('digest.readonly')),
    error ? h(ErrorBanner, { error: error }) : null,
    loading && !data ? h(Empty, { loading: true }, t('digest.loading')) : null,
    data
      ? h(
          'div',
          null,
          data.errors && data.errors.length
            ? h(
                'div',
                { className: 'dtr-note', role: 'status' },
                data.errors
                  .map(function (e: any) {
                    return (e.platform || '') + ' ' + (e.section || '') + ': ' + (e.code || 'error') + ' — ' + (e.message || '')
                  })
                  .join('; ')
              )
            : null,
          h('textarea', {
            className: 'dtr-textarea dtr-digest-md',
            readOnly: true,
            'aria-label': t('digest.preview'),
            value: markdown,
            rows: Math.min(24, Math.max(8, markdown.split('\n').length + 1))
          }),
          notice ? h('p', { className: 'dtr-lzero', role: 'status' }, notice) : null
        )
      : null
  )
}
