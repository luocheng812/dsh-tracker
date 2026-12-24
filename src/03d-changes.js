  /* ---- "What changed since I last looked" (#31): a read-only digest + local-only cursor mark ---- */

  function ChangesStrip(props) {
    var tick = props.tick
    var dataHook = React.useState(null)
    var data = dataHook[0]
    var setData = dataHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var busyHook = React.useState(false)
    var busy = busyHook[0]
    var setBusy = busyHook[1]
    var noticeHook = React.useState('')
    var notice = noticeHook[0]
    var setNotice = noticeHook[1]
    var seqRef = React.useRef(0)

    var load = React.useCallback(function () {
      var seq = ++seqRef.current
      api('changes').then(function (value) {
        if (seq !== seqRef.current) return
        setData(value)
        setError(null)
      }).catch(function (err) { if (seq === seqRef.current) setError(err) })
    }, [])

    React.useEffect(function () { load() }, [tick, load])

    function mark() {
      setBusy(true)
      setNotice('')
      api('changes/mark', { method: 'POST', body: { platform: 'github' } }).then(function () {
        setBusy(false)
        setNotice(t('changes.marked'))
        load()
      }).catch(function (err) { setBusy(false); setError(err) })
    }

    if (error && !data) return h('div', { className: 'dtr-card', style: { marginBottom: '12px' } }, h(ErrorBanner, { error: error }))
    if (!data) return null
    return h('div', { className: 'dtr-card dtr-changes', style: { marginBottom: '12px' } },
      h('div', { className: 'dtr-lsec-head' },
        h('h3', null, t('changes.title')),
        h('button', { type: 'button', className: 'dtr-btn', onClick: mark, disabled: busy }, t('changes.mark'))),
      data.firstRun
        ? h('p', { className: 'dtr-lzero' }, t('changes.firstRun'))
        : h('div', null,
            h('p', { className: 'dtr-lzero' }, t('changes.since') + ' ' + String(data.since || '').replace('T', ' ').slice(0, 16) + ' · ' + (data.counts ? data.counts.total : 0) + ' ' + t('changes.items')),
            !data.items || !data.items.length ? h('p', { className: 'dtr-lzero' }, t('changes.none')) :
              h('div', { className: 'dtr-links' }, data.items.map(function (item, i) {
                var label = item.kind === 'pr' ? '!' + item.number : '#' + item.number
                return h('a', { key: (item.platform || '') + '|' + (item.project || '') + '|' + item.number + '|' + i, className: 'dtr-link-row', href: item.url || '#', target: '_blank', rel: 'noreferrer' },
                  h('span', { className: 'num' }, label),
                  h('span', { className: 'dtr-link-title' }, item.title || ''),
                  h('span', { className: 'dtr-lbadge muted' }, (item.platform || '') + ' ' + (item.project || '')),
                  h('span', { className: 'dtr-link-branch' }, shortTime(item.updatedAt)))
              }))),
      error ? h(ErrorBanner, { error: error }) : null,
      notice ? h('p', { className: 'dtr-lzero', role: 'status' }, notice) : null,
      h('p', { className: 'dtr-lzero' }, t('changes.readonly')))
  }

