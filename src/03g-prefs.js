  /* ---- Local repository preferences (#35): pin / group / ignore. Local stateDir only. ---- */

  function LocalPrefControls(props) {
    var repo = props.repo
    var pref = props.pref || { pinned: false, group: '', ignored: false }
    var onSaved = props.onSaved
    var busyHook = React.useState(false)
    var busy = busyHook[0]
    var setBusy = busyHook[1]
    var errorHook = React.useState(null)
    var error = errorHook[0]
    var setError = errorHook[1]
    var groupHook = React.useState(pref.group || '')
    var group = groupHook[0]
    var setGroup = groupHook[1]

    React.useEffect(function () { setGroup(pref.group || '') }, [repo && repo.dir])

    function save(patch) {
      setBusy(true)
      setError(null)
      api('local/prefs', { method: 'POST', body: Object.assign({ dir: repo.dir }, patch) })
        .then(function (value) { setBusy(false); if (onSaved) onSaved(value) })
        .catch(function (err) { setBusy(false); setError(err) })
    }

    return h('div', { className: 'dtr-prefs' },
      h('div', { className: 'dtr-prefs-row' },
        h('button', { type: 'button', className: 'dtr-btn' + (pref.pinned ? ' primary' : ''), disabled: busy, onClick: function () { save({ pinned: !pref.pinned }) }, 'aria-pressed': !!pref.pinned }, h(Glyph, { name: 'push', size: 12 }), pref.pinned ? t('local.prefs.unpin') : t('local.prefs.pin')),
        h('button', { type: 'button', className: 'dtr-btn' + (pref.ignored ? ' primary' : ''), disabled: busy, onClick: function () { save({ ignored: !pref.ignored }) }, 'aria-pressed': !!pref.ignored }, pref.ignored ? t('local.prefs.unignore') : t('local.prefs.ignore')),
        h('input', { className: 'dtr-input dtr-prefs-group', placeholder: t('local.prefs.group'), 'aria-label': t('local.prefs.group'), value: group, onChange: function (e) { setGroup(fieldValue(e)) }, maxLength: 40 }),
        h('button', { type: 'button', className: 'dtr-btn', disabled: busy, onClick: function () { save({ group: group }) } }, t('save'))),
      error ? h(ErrorBanner, { error: error }) : null)
  }

  /** Sort visible repos: pinned first, then original order (pinned only affects the list). */
  function sortVisibleRepos(repos, prefs) {
    var p = prefs || {}
    return (repos || []).slice().sort(function (a, b) {
      var pa = p[a.dir] && p[a.dir].pinned ? 1 : 0
      var pb = p[b.dir] && p[b.dir].pinned ? 1 : 0
      return pb - pa
    })
  }
