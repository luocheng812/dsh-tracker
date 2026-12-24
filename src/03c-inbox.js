  /* ---- Read-only cross-repo inbox (#26): assigned to me / review requested / my PR CI failing ---- */

  var INBOX_BUCKETS = [
    { key: 'assigned', label: 'inbox.bucket.assigned', icon: 'inbox' },
    { key: 'reviewRequested', label: 'inbox.bucket.reviewRequested', icon: 'review' },
    { key: 'ciFailing', label: 'inbox.bucket.ciFailing', icon: 'check' }
  ]

  function InboxView(props) {
    var tick = props.tick
    var dataHook = React.useState(null)
    var data = dataHook[0]
    var setData = dataHook[1]
    var loadingHook = React.useState(true)
    var loading = loadingHook[0]
    var setLoading = loadingHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var seqRef = React.useRef(0)

    var load = React.useCallback(function () {
      var seq = ++seqRef.current
      setLoading(true)
      setError(null)
      api('inbox')
        .then(function (value) {
          if (seq !== seqRef.current) return
          setData(value)
          setLoading(false)
        })
        .catch(function (err) {
          if (seq !== seqRef.current) return
          setError(err)
          setLoading(false)
        })
    }, [])

    React.useEffect(function () { load() }, [tick, load])

    if (loading && !data) return h('div', { className: 'dtr-card dtr-main' }, h(Empty, { loading: true }, t('inbox.loading')))
    if (error && !data) {
      return h('div', { className: 'dtr-card dtr-main' },
        h(ErrorBanner, { error: error }),
        h('button', { type: 'button', className: 'dtr-btn', onClick: load }, h(Glyph, { name: 'refresh' }), t('refresh')))
    }
    var counts = (data && data.counts) || { assigned: 0, reviewRequested: 0, ciFailing: 0, total: 0 }
    var buckets = (data && data.buckets) || {}
    var errors = (data && data.errors) || []

    return h('div', { className: 'dtr-inbox' },
      h(ChangesStrip, { tick: tick }),
      h('div', { className: 'dtr-note' }, t('inbox.readonly')),
      errors.length ? h('div', { className: 'dtr-note' }, errors.map(function (e) { return (e.platform || '') + ' · ' + e.bucket + ': ' + e.message }).join('; ')) : null,
      INBOX_BUCKETS.map(function (bucket) {
        var items = buckets[bucket.key] || []
        return h('div', { key: bucket.key, className: 'dtr-card', style: { marginBottom: '12px' } },
          h('h3', null, h(Glyph, { name: bucket.icon }), ' ' + t(bucket.label) + ' (' + (counts[bucket.key] || 0) + ')'),
          items.length === 0
            ? h(Empty, { icon: 'inbox' }, t('inbox.empty'))
            : h('div', { className: 'dtr-repos' }, items.map(function (item, i) {
                var label = item.kind === 'pr' ? '!' + item.number : '#' + item.number
                var key = item.platform + '|' + item.project + '|' + item.number + '|' + i
                return h('a', { key: key, className: 'dtr-row dtr-inbox-row', href: item.url || '#', target: '_blank', rel: 'noreferrer' },
                  h('span', { className: 'num' }, label),
                  h('span', { className: 'dtr-inbox-body' },
                    h('span', { className: 'title' }, item.title),
                    h('span', { className: 'meta' },
                      h(PlatformBadge, { platform: item.platform }),
                      h('span', null, item.project),
                      item.isDraft ? h('span', { className: 'dtr-tag' }, t('inbox.draft')) : null,
                      item.author && item.author.login ? h('span', { className: 'dtr-author' }, item.author.login) : null,
                      item.updatedAt ? h('span', { className: 'dtr-time' }, shortTime(item.updatedAt)) : null)))
              })))
      }))
  }

