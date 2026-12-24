/** Local repository preferences (#35): pin / group / ignore. Local stateDir only. */
import { h, React } from '../h.ts'
import { api } from '../api.ts'
import { t } from '../i18n.ts'
import { Glyph, ErrorBanner, fieldValue } from '../components/common.ts'

export function LocalPrefControls(props: any) {
  const repo = props.repo
  const pref = props.pref || { pinned: false, group: '', ignored: false }
  const onSaved = props.onSaved
  const busyHook = React.useState<any>(false)
  const busy = busyHook[0]
  const setBusy = busyHook[1]
  const errorHook = React.useState<any>(null)
  const error = errorHook[0]
  const setError = errorHook[1]
  const groupHook = React.useState<any>(pref.group || '')
  const group = groupHook[0]
  const setGroup = groupHook[1]

  React.useEffect(
    function () {
      setGroup(pref.group || '')
    },
    [repo && repo.dir]
  )

  function save(patch: any) {
    setBusy(true)
    setError(null)
    api('local/prefs', { method: 'POST', body: Object.assign({ dir: repo.dir }, patch) })
      .then(function (value: any) {
        setBusy(false)
        if (onSaved) onSaved(value)
      })
      .catch(function (err: any) {
        setBusy(false)
        setError(err)
      })
  }

  return h(
    'div',
    { className: 'dtr-prefs' },
    h(
      'div',
      { className: 'dtr-prefs-row' },
      h(
        'button',
        {
          type: 'button',
          className: 'dtr-btn' + (pref.pinned ? ' primary' : ''),
          disabled: busy,
          onClick: function () {
            save({ pinned: !pref.pinned })
          },
          'aria-pressed': !!pref.pinned
        },
        h(Glyph, { name: 'push', size: 12 }),
        pref.pinned ? t('local.prefs.unpin') : t('local.prefs.pin')
      ),
      h(
        'button',
        {
          type: 'button',
          className: 'dtr-btn' + (pref.ignored ? ' primary' : ''),
          disabled: busy,
          onClick: function () {
            save({ ignored: !pref.ignored })
          },
          'aria-pressed': !!pref.ignored
        },
        pref.ignored ? t('local.prefs.unignore') : t('local.prefs.ignore')
      ),
      h('input', {
        className: 'dtr-input dtr-prefs-group',
        placeholder: t('local.prefs.group'),
        'aria-label': t('local.prefs.group'),
        value: group,
        onChange: function (e: any) {
          setGroup(fieldValue(e))
        },
        maxLength: 40
      }),
      h(
        'button',
        {
          type: 'button',
          className: 'dtr-btn',
          disabled: busy,
          onClick: function () {
            save({ group: group })
          }
        },
        t('save')
      )
    ),
    error ? h(ErrorBanner, { error: error }) : null
  )
}

/** Sort visible repos: pinned first, then original order (pinned only affects the list). */
export function sortVisibleRepos(repos: any, prefs: any) {
  const p = prefs || {}
  return (repos || []).slice().sort(function (a: any, b: any) {
    const pa = p[a.dir] && p[a.dir].pinned ? 1 : 0
    const pb = p[b.dir] && p[b.dir].pinned ? 1 : 0
    return pb - pa
  })
}
