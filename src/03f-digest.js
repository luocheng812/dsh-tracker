  /* ---- Weekly / standup digest (#34): read-only Markdown preview + copy ---- */

  function WeeklyDigestView(props) {
    var tick = props.tick
    var daysHook = React.useState(7)
    var days = daysHook[0]
    var setDays = daysHook[1]
    var dataHook = React.useState(null)
    var data = dataHook[0]
    var setData = dataHook[1]
    var loadingHook = React.useState(false)
    var loading = loadingHook[0]
    var setLoading = loadingHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var noticeHook = React.useState('')
    var notice = noticeHook[0]
    var setNotice = noticeHook[1]
    var seqRef = React.useRef(0)

    var load = React.useCallback(function () {
      var seq = ++seqRef.current
      setLoading(true)
      setError(null)
      api('digest?days=' + days)
        .then(function (value) { if (seq !== seqRef.current) return; setData(value); setLoading(false) })
        .catch(function (err) { if (seq !== seqRef.current) return; setError(err); setLoading(false) })
    }, [days])

    React.useEffect(function () { load() }, [tick, load])

    function copy() {
      if (!data) return
      copyLocalPath(data.markdown || dataDigestMarkdown(data)).then(function (ok) {
        setNotice(ok ? t('digest.copied') : t('digest.copyFailed'))
      })
    }

    function dataDigestMarkdown(value) {
      var v = value || {}
      var lines = ['# 周报 / 站会摘要 (' + v.since + ' → ' + v.until + ', ' + v.days + ' 天)', '']
      var labels = { merged: '已合并 PR', closedIssues: '已关闭 issue', openedPullRequests: '新建 PR', openedIssues: '新建 issue' }
      var counts = v.counts || {}
      ;['merged', 'closedIssues', 'openedPullRequests', 'openedIssues'].forEach(function (key) {
        lines.push('## ' + labels[key] + ' (' + (counts[key] || 0) + ')')
        var list = (v.sections && v.sections[key]) || []
        if (!list.length) lines.push('- （无）')
        list.forEach(function (item) {
          var label = item.kind === 'pr' ? '!' + item.number : '#' + item.number
          lines.push('- ' + (item.platform ? item.platform + ':' : '') + (item.project || '?') + ' ' + label + ' ' + item.title + (item.url ? ' · ' + item.url : ''))
        })
        lines.push('')
      })
      return lines.join('\n')
    }

    var markdown = data ? (data.markdown || dataDigestMarkdown(data)) : ''
    return h('div', { className: 'dtr-card dtr-main dtr-digest', style: { marginBottom: '12px' } },
      h('div', { className: 'dtr-lsec-head' }, h('h3', null, t('digest.title'))),
      h('div', { className: 'dtr-toolbar' },
        h(Segmented, { options: [{ value: 7, label: '7 ' + t('digest.days') }, { value: 14, label: '14 ' + t('digest.days') }, { value: 30, label: '30 ' + t('digest.days') }], onChange: function (v) { setDays(Number(v)) } }),
        h('span', { className: 'grow' }),
        h('button', { type: 'button', className: 'dtr-btn', onClick: load, disabled: loading }, h(Glyph, { name: 'refresh' }), t('refresh')),
        h('button', { type: 'button', className: 'dtr-btn', onClick: copy, disabled: !data }, t('digest.copy'))),
      h('p', { className: 'dtr-lzero' }, t('digest.readonly')),
      error ? h(ErrorBanner, { error: error }) : null,
      loading && !data ? h(Empty, { loading: true }, t('digest.loading')) : null,
      data ? h('div', null,
        data.errors && data.errors.length ? h('div', { className: 'dtr-note', role: 'status' }, data.errors.map(function (e) { return (e.platform || '') + ' ' + (e.section || '') + ': ' + (e.code || 'error') + ' — ' + (e.message || '') }).join('; ')) : null,
        h('textarea', { className: 'dtr-textarea dtr-digest-md', readOnly: true, 'aria-label': t('digest.preview'), value: markdown, rows: Math.min(24, Math.max(8, markdown.split('\n').length + 1)) }),
        notice ? h('p', { className: 'dtr-lzero', role: 'status' }, notice) : null
      ) : null)
  }

