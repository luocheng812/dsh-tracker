/** Local-first "My projects" view: read-only git state of local repositories. */
import { h, React } from '../h.ts'
import { api } from '../api.ts'
import { t } from '../i18n.ts'
import { platformName, Glyph, Empty, ErrorBanner, fieldValue } from '../components/common.ts'
import { copyLocalPath } from '../components/common.ts'
import { sortVisibleRepos, LocalPrefControls } from './LocalPrefControls.ts'

let localDesktopOpener: any = null
export function setLocalDesktopOpener(v: any) {
  localDesktopOpener = v
}

export function LocalStat(props: any) {
  return h(
    'div',
    { className: 'dtr-stat' + (props.alert ? ' alert' : '') },
    h('div', { className: 'dtr-stat-num' }, props.value),
    h('div', { className: 'dtr-stat-label' }, props.label),
    props.hint ? h('div', { className: 'dtr-stat-hint' }, props.hint) : null
  )
}

export function changeTone(code: any) {
  if (code === '??') return 'new'
  if (code.indexOf('D') >= 0) return 'del'
  if (code.indexOf('R') >= 0) return 'ren'
  return 'mod'
}

export function LocalView(props: any) {
  const tick = props.tick
  const onOpenRemote = props.onOpenRemote
  const snapHook = React.useState<any>(null)
  const snap = snapHook[0]
  const setSnap = snapHook[1]
  const loadingHook = React.useState<any>(true)
  const loading = loadingHook[0]
  const setLoading = loadingHook[1]
  const errorHook = React.useState<any>(null)
  const error = errorHook[0]
  const setError = errorHook[1]
  const filterHook = React.useState<any>('attention')
  const filter = filterHook[0]
  const setFilter = filterHook[1]
  const qHook = React.useState<any>('')
  const q = qHook[0]
  const setQ = qHook[1]
  const selectedHook = React.useState<any>(null)
  const selected = selectedHook[0]
  const setSelected = selectedHook[1]
  const detailHook = React.useState<any>(null)
  const detail = detailHook[0]
  const setDetail = detailHook[1]
  const detailLoadingHook = React.useState<any>(false)
  const detailLoading = detailLoadingHook[0]
  const setDetailLoading = detailLoadingHook[1]
  const detailErrorHook = React.useState<any>(null)
  const detailError = detailErrorHook[0]
  const setDetailError = detailErrorHook[1]
  const reqRef = React.useRef<any>(0)
  const loadRef = React.useRef<any>(0)
  const noticeHook = React.useState<any>(null)
  const notice = noticeHook[0]
  const setNotice = noticeHook[1]
  const prefsHook = React.useState<any>({})
  const prefs = prefsHook[0]
  const setPrefs = prefsHook[1]
  const showIgnoredHook = React.useState<any>(false)
  const showIgnored = showIgnoredHook[0]
  const setShowIgnored = showIgnoredHook[1]
  const groupFilterHook = React.useState<any>('all')
  const groupFilter = groupFilterHook[0]
  const setGroupFilter = groupFilterHook[1]

  const loadPrefs = React.useCallback(function () {
    api('local/prefs')
      .then(function (value: any) {
        setPrefs((value && value.repos) || {})
      })
      .catch(function () {})
  }, [])
  React.useEffect(
    function () {
      loadPrefs()
    },
    [tick, loadPrefs]
  )

  function savedPrefs(value: any) {
    if (value && value.repos) setPrefs(value.repos)
    loadPrefs()
  }

  const load = React.useCallback(function (force: any) {
    const seq = ++loadRef.current
    setLoading(true)
    setError(null)
    api('local' + (force ? '?refresh=1' : ''))
      .then(function (value: any) {
        if (seq !== loadRef.current) return
        setSnap(value)
        setLoading(false)
      })
      .catch(function (err: any) {
        if (seq !== loadRef.current) return
        setError(err)
        setLoading(false)
      })
  }, [])

  React.useEffect(
    function () {
      load(tick > 0)
    },
    [tick, load]
  )

  const repos = (snap && snap.repos) || []
  // Attention comes from the Host (server knows the configured rules); old Hosts without
  // the field fall back to the original dirty || ahead rule so nothing breaks.
  const isAttention = function (r: any) {
    return r.attention ? r.attention.needs === true : r.changed.length > 0 || r.ahead > 0
  }
  const reasonsOf = function (r: any) {
    return r.attention && r.attention.reasons ? r.attention.reasons : []
  }
  const attention = repos.filter(isAttention)
  let visible = repos.filter(function (r: any) {
    const pref = prefs[r.dir] || {}
    if (pref.ignored && !showIgnored) return false
    if (groupFilter !== 'all' && (pref.group || '') !== groupFilter) return false
    if (filter === 'attention' && !isAttention(r)) return false
    if (filter === 'dirty' && !(r.changed.length > 0)) return false
    if (filter === 'ahead' && !(r.ahead > 0)) return false
    if (q) {
      const needle = q.toLowerCase()
      if (
        r.name.toLowerCase().indexOf(needle) < 0 &&
        r.dir.toLowerCase().indexOf(needle) < 0 &&
        (r.slug || '').toLowerCase().indexOf(needle) < 0
      )
        return false
    }
    return true
  })
  visible = sortVisibleRepos(visible, prefs)

  // Auto-select the first repo that needs attention (or the first repo).
  React.useEffect(
    function () {
      if (!snap) return
      if (
        selected &&
        repos.some(function (r: any) {
          return r.dir === selected
        })
      ) {
        if (detail && detail.dir === selected) return
      } else if (repos.length) {
        const pick = attention.length ? attention[0].dir : repos[0].dir
        setSelected(pick)
      } else {
        setSelected(null)
        setDetail(null)
      }
    },
    [snap]
  )

  React.useEffect(
    function () {
      if (!selected) {
        setDetail(null)
        return
      }
      const token = ++reqRef.current
      setDetailLoading(true)
      setDetailError(null)
      api('local/repo?dir=' + encodeURIComponent(selected))
        .then(function (value: any) {
          if (token === reqRef.current) {
            setDetail(value)
            setDetailLoading(false)
          }
        })
        .catch(function (err: any) {
          if (token === reqRef.current) {
            setDetailError(err)
            setDetailLoading(false)
          }
        })
    },
    [selected, tick]
  )

  function pick(repo: any) {
    setSelected(repo.dir)
  }

  if (loading && !snap) {
    return h('div', { className: 'dtr-card dtr-main' }, h(Empty, { loading: true }, t('local.loading')))
  }
  if (error && !snap) {
    return h(
      'div',
      { className: 'dtr-card dtr-main' },
      h(ErrorBanner, { error: error }),
      h(
        'div',
        { className: 'dtr-row-actions' },
        h(
          'button',
          {
            type: 'button',
            className: 'dtr-btn',
            onClick: function () {
              load(true)
            }
          },
          t('refresh')
        )
      )
    )
  }
  const counts = (snap && snap.counts) || { total: 0, dirty: 0, ahead: 0, noUpstream: 0, noCommits: 0 }
  if (!snap) return null

  return h(
    'div',
    { className: 'dtr-local' },
    h(
      'div',
      { className: 'dtr-stats' },
      h(LocalStat, {
        value: counts.total,
        label: t('local.stat.total'),
        hint:
          snap.roots && snap.roots.length
            ? snap.source === 'config'
              ? t('local.scope') + ': localRoots'
              : t('local.scope') + ': DSH workspaces'
            : t('local.empty.all')
      }),
      h(LocalStat, {
        value: attention.length,
        label: t('local.stat.attention'),
        alert: attention.length > 0,
        hint: t('local.stat.attention.hint')
      }),
      h(LocalStat, { value: counts.dirty, label: t('local.stat.dirty') }),
      h(LocalStat, { value: counts.ahead, label: t('local.stat.ahead') }),
      h(LocalStat, { value: counts.noUpstream, label: t('local.stat.noupstream') })
    ),
    error ? h(ErrorBanner, { error: error }) : null,
    repoCountIsZero(snap)
      ? h(
          'div',
          { className: 'dtr-card dtr-main' },
          h(Empty, { icon: 'inbox' }, t('local.empty.all')),
          h(
            'p',
            { className: 'dtr-set-hint', style: { textAlign: 'center', margin: '0 auto 6px', maxWidth: '560px' } },
            t('local.empty.hint')
          )
        )
      : h(
          'div',
          { className: 'dtr-lgrid' },
          h(
            'div',
            { className: 'dtr-card dtr-lside' },
            h(
              'div',
              { className: 'dtr-lside-head' },
              h('h3', null, t('mode.local')),
              h('span', { className: 'dtr-lcount' }, visible.length + ' / ' + repos.length)
            ),
            h('input', {
              className: 'dtr-input',
              placeholder: t('local.search'),
              value: q,
              'aria-label': t('local.search'),
              onChange: function (e: any) {
                setQ(fieldValue(e))
              },
              style: { marginBottom: '10px' }
            }),
            h(
              'div',
              { className: 'dtr-lfilter', role: 'tablist' },
              [
                ['attention', t('local.filter.attention') + ' ' + attention.length],
                ['all', t('local.filter.all') + ' ' + repos.length],
                ['dirty', t('local.filter.dirty') + ' ' + counts.dirty],
                ['ahead', t('local.filter.ahead') + ' ' + counts.ahead]
              ].map(function (item: any) {
                return h(
                  'button',
                  {
                    key: item[0],
                    type: 'button',
                    role: 'tab',
                    'aria-selected': filter === item[0],
                    className: 'dtr-lfilter-btn' + (filter === item[0] ? ' active' : ''),
                    onClick: function () {
                      setFilter(item[0])
                    }
                  },
                  item[1]
                )
              })
            ),
            h(
              'div',
              { className: 'dtr-lfilter dtr-prefs-filter' },
              ['all'].concat(groupNames(prefs)).map(function (g: any) {
                return h(
                  'button',
                  {
                    key: g,
                    type: 'button',
                    className: 'dtr-lfilter-btn' + (groupFilter === g ? ' active' : ''),
                    onClick: function () {
                      setGroupFilter(g)
                    }
                  },
                  g === 'all' ? t('local.prefs.allGroups') : g
                )
              }),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dtr-lfilter-btn' + (showIgnored ? ' active' : ''),
                  onClick: function () {
                    setShowIgnored(!showIgnored)
                  }
                },
                showIgnored ? t('local.prefs.hideIgnored') : t('local.prefs.showIgnored')
              )
            ),
            visible.length === 0
              ? h(Empty, { icon: 'inbox' }, filter === 'attention' ? t('local.empty.attention') : t('local.empty.all'))
              : h(
                  'div',
                  { className: 'dtr-lrepos' },
                  visible.map(function (repo: any) {
                    const active = selected === repo.dir
                    const flags = []
                    if (repo.changed.length)
                      flags.push(h('span', { key: 'd', className: 'dtr-lbadge dirty' }, t('local.dirty') + ' ' + repo.changed.length))
                    if (repo.ahead) flags.push(h('span', { key: 'a', className: 'dtr-lbadge ahead' }, t('local.ahead') + ' ' + repo.ahead))
                    if (repo.behind)
                      flags.push(h('span', { key: 'b', className: 'dtr-lbadge muted' }, t('local.behind') + ' ' + repo.behind))
                    if (!repo.upstream) flags.push(h('span', { key: 'n', className: 'dtr-lbadge muted' }, t('local.noUpstream')))
                    if (reasonsOf(repo).indexOf('behind') >= 0)
                      flags.push(h('span', { key: 'ab', className: 'dtr-lbadge dirty' }, t('local.attention.behind')))
                    if (reasonsOf(repo).indexOf('no-upstream') >= 0)
                      flags.push(h('span', { key: 'an', className: 'dtr-lbadge dirty' }, t('local.attention.noUpstream')))
                    if (reasonsOf(repo).indexOf('stale') >= 0)
                      flags.push(
                        h(
                          'span',
                          { key: 'as', className: 'dtr-lbadge dirty' },
                          t('local.attention.stale') +
                            (repo.attention.staleDays != null ? ' ' + repo.attention.staleDays + t('local.attention.days') : '')
                        )
                      )
                    return h(
                      'button',
                      {
                        key: repo.dir,
                        type: 'button',
                        className: 'dtr-lrepo' + (active ? ' active' : ''),
                        'aria-pressed': !!active,
                        onClick: function () {
                          pick(repo)
                        }
                      },
                      h(
                        'div',
                        { className: 'dtr-lrepo-top' },
                        h('span', { className: 'dtr-lrepo-name' }, repo.name),
                        h(
                          'span',
                          { className: 'dtr-lrepo-date' },
                          repo.lastCommit && repo.lastCommit.date ? repo.lastCommit.date : t('local.noCommits')
                        )
                      ),
                      h(
                        'div',
                        { className: 'dtr-lrepo-meta' },
                        h('span', { className: 'dtr-lrepo-branch' }, h(Glyph, { name: 'branch', size: 12 }), repo.branch),
                        repo.platform ? h('span', { className: 'dtr-lrepo-host' }, platformName(repo.platform)) : null
                      ),
                      flags.length
                        ? h('div', { className: 'dtr-lrepo-flags' }, flags)
                        : h('div', { className: 'dtr-lrepo-flags' }, h('span', { className: 'dtr-lbadge clean' }, t('local.clean'))),
                      repo.lastCommit && repo.lastCommit.subject
                        ? h('div', { className: 'dtr-lrepo-subject' }, repo.lastCommit.subject)
                        : null
                    )
                  })
                )
          ),
          h(
            'div',
            { className: 'dtr-card dtr-main dtr-ldetail' },
            !selected
              ? h(Empty, { icon: 'inbox' }, t('local.detail.none'))
              : detailLoading && (!detail || detail.dir !== selected)
                ? h(Empty, { loading: true }, t('local.loading'))
                : detailError
                  ? h('div', null, h(ErrorBanner, { error: detailError }))
                  : detail
                    ? h(LocalDetail, {
                        repo: detail,
                        onOpenRemote: onOpenRemote,
                        notice: notice,
                        setNotice: setNotice,
                        pref: prefs[detail.dir],
                        onPrefsSaved: savedPrefs
                      })
                    : null
          )
        ),
    h('p', { className: 'dtr-lnote' }, t('local.readonly'))
  )
}

export function groupNames(prefs: any) {
  const names: string[] = []
  Object.keys(prefs || {}).forEach(function (dir: any) {
    const g = prefs[dir] && prefs[dir].group
    if (g && names.indexOf(g) < 0) names.push(g)
  })
  return names.sort()
}

/* Local ↔ remote branch links (#29): current local branch → matching PRs → closing issues. On demand only. */
export function LocalLinks(props: any) {
  const dir = props.dir
  const linksHook = React.useState<any>(null)
  const links = linksHook[0]
  const setLinks = linksHook[1]
  const loadingHook = React.useState<any>(false)
  const loading = loadingHook[0]
  const setLoading = loadingHook[1]
  const errorHook = React.useState<any>(null)
  const error = errorHook[0]
  const setError = errorHook[1]
  const seqRef = React.useRef<any>(0)

  React.useEffect(
    function () {
      seqRef.current++
      setLinks(null)
      setError(null)
      setLoading(false)
    },
    [dir]
  )

  function load() {
    const seq = ++seqRef.current
    setLoading(true)
    setError(null)
    api('local/links?dir=' + encodeURIComponent(dir))
      .then(function (value: any) {
        if (seq !== seqRef.current) return
        setLinks(value)
        setLoading(false)
      })
      .catch(function (err: any) {
        if (seq !== seqRef.current) return
        setError(err)
        setLoading(false)
      })
  }

  const stateLabel = function (s: any) {
    return t('links.state.' + s) || s
  }

  function row(key: any, href: any, num: any, title: any, extra: any) {
    return h(
      'a',
      { key: key, className: 'dtr-link-row', href: href || '#', target: '_blank', rel: 'noreferrer' },
      h('span', { className: 'num' }, num),
      h('span', { className: 'dtr-link-title' }, title),
      extra || null
    )
  }

  let body = null
  if (links) {
    const pullRows = (links.pulls || []).map(function (p: any) {
      return row(
        'pr-' + p.number,
        p.url,
        '!' + p.number,
        p.title,
        h(
          'span',
          { className: 'dtr-link-meta' },
          h('span', { className: 'dtr-lbadge muted' }, stateLabel(p.state)),
          p.isDraft ? h('span', { className: 'dtr-lbadge muted' }, t('inbox.draft')) : null,
          p.head ? h('span', { className: 'dtr-link-branch' }, p.head + ' → ' + p.base) : null
        )
      )
    })
    const issueRows = (links.issues || []).map(function (it: any) {
      return row(
        'issue-' + it.number,
        it.url,
        '#' + it.number,
        it.title,
        h('span', { className: 'dtr-lbadge muted' }, stateLabel(it.state))
      )
    })
    body = h(
      'div',
      null,
      (links.errors || []).length
        ? h(
            'div',
            { className: 'dtr-note', role: 'status' },
            links.errors
              .map(function (e: any) {
                return e.code + ': ' + e.message
              })
              .join('; ')
          )
        : null,
      links.supported === false
        ? null
        : h(
            'div',
            null,
            h(
              'div',
              { className: 'dtr-lsec-head' },
              h('h4', null, t('links.pulls')),
              h('span', { className: 'dtr-lsec-count' }, (links.pulls || []).length)
            ),
            pullRows.length === 0 ? h('p', { className: 'dtr-lzero' }, t('links.noPulls')) : h('div', { className: 'dtr-links' }, pullRows)
          ),
      links.supported === false
        ? null
        : h(
            'div',
            null,
            h(
              'div',
              { className: 'dtr-lsec-head' },
              h('h4', null, t('links.issues')),
              h('span', { className: 'dtr-lsec-count' }, (links.issues || []).length)
            ),
            issueRows.length === 0
              ? h('p', { className: 'dtr-lzero' }, t('links.noIssues'))
              : h('div', { className: 'dtr-links' }, issueRows)
          ),
      (links.candidateIssueNumbers || []).length
        ? h(
            'p',
            { className: 'dtr-lzero' },
            t('links.candidates') +
              ': ' +
              links.candidateIssueNumbers
                .map(function (n: any) {
                  return '#' + n
                })
                .join(' ')
          )
        : null
    )
  }

  return h(
    'div',
    { className: 'dtr-lsec dtr-local-links' },
    h(
      'div',
      { className: 'dtr-lsec-head' },
      h('h4', null, t('links.title')),
      h(
        'button',
        { type: 'button', className: 'dtr-btn', onClick: load, disabled: loading },
        loading ? t('loading') : links ? t('links.refresh') : t('links.find')
      )
    ),
    h('p', { className: 'dtr-lzero' }, t('links.hint')),
    error ? h(ErrorBanner, { error: error }) : null,
    body
  )
}

export function repoCountIsZero(snap: any) {
  return !snap || !snap.repos || snap.repos.length === 0
}

export function LocalDetail(props: any) {
  const repo = props.repo
  const notice = props.notice
  const setNotice = props.setNotice
  function notify(kind: any, text: any) {
    if (setNotice) setNotice({ kind: kind, text: text })
  }
  function copyPath() {
    copyLocalPath(repo.dir).then(function (ok: any) {
      notify(ok ? 'ok' : 'err', ok ? t('local.action.copied') : t('local.action.copyFailed') + repo.dir)
    })
  }
  function openFolder() {
    if (!localDesktopOpener) {
      notify('err', t('local.action.unsupported'))
      return
    }
    try {
      localDesktopOpener.open({ path: repo.dir }).then(
        function (res: any) {
          if (res && res.ok === true) notify('ok', t('local.action.opened'))
          else notify('err', t('local.action.openFailed'))
        },
        function () {
          notify('err', t('local.action.openFailed'))
        }
      )
    } catch (err) {
      notify('err', t('local.action.openFailed'))
    }
  }
  let totalAdd = 0
  let totalDel = 0
  const stats: Record<string, any> = {}
  ;(repo.numstat || []).forEach(function (n: any) {
    stats[n.file] = n
    if (n.add !== null) totalAdd += n.add
    if (n.del !== null) totalDel += n.del
  })
  const codeLabel: Record<string, string> = { '??': 'NEW', M: 'MOD', A: 'ADD', D: 'DEL', R: 'REN', C: 'COPY', U: 'CONFLICT' }
  return h(
    'div',
    { className: 'dtr-ldetail-body' },
    h(
      'div',
      { className: 'dtr-ldetail-head' },
      h(
        'div',
        { className: 'dtr-ldetail-title' },
        h('h3', { className: 'dtr-ldetail-name' }, repo.name),
        repo.platform ? h('span', { className: 'dtr-badge ' + repo.platform }, platformName(repo.platform)) : null,
        repo.private ? h('span', { className: 'dtr-badge' }, t('projects.private')) : null
      ),
      h('div', { className: 'dtr-ldetail-path' }, repo.dir)
    ),
    h(
      'div',
      { className: 'dtr-ldetail-chips' },
      h('span', { className: 'dtr-lbadge muted' }, h(Glyph, { name: 'branch', size: 12 }), ' ' + repo.branch),
      repo.upstream
        ? h('span', { className: 'dtr-lbadge muted' }, repo.upstream)
        : h('span', { className: 'dtr-lbadge muted' }, t('local.noUpstream')),
      repo.ahead ? h('span', { className: 'dtr-lbadge ahead' }, '↑ ' + repo.ahead + ' ' + t('local.ahead')) : null,
      repo.behind ? h('span', { className: 'dtr-lbadge dirty' }, '↓ ' + repo.behind + ' ' + t('local.behind')) : null,
      repo.slug ? h('span', { className: 'dtr-ldetail-slug' }, repo.slug) : null
    ),
    h(
      'div',
      { className: 'dtr-ldetail-actions' },
      h(LocalPrefControls, { repo: repo, pref: props.pref, onSaved: props.onPrefsSaved }),
      h('button', { type: 'button', className: 'dtr-btn', onClick: copyPath }, t('local.action.copy')),
      h('button', { type: 'button', className: 'dtr-btn', onClick: openFolder }, t('local.action.openFolder')),
      repo.slug && props.onOpenRemote
        ? h(
            'button',
            {
              type: 'button',
              className: 'dtr-btn',
              onClick: function () {
                props.onOpenRemote(repo)
              }
            },
            h(Glyph, { name: 'external', size: 14 }),
            t('local.remote.open')
          )
        : null,
      notice ? h('span', { className: 'dtr-ldetail-remote-hint', role: notice.kind === 'err' ? 'alert' : 'status' }, notice.text) : null,
      repo.slug && props.onOpenRemote ? h('span', { className: 'dtr-ldetail-remote-hint' }, t('local.remote.hint')) : null
    ),
    h(
      'div',
      { className: 'dtr-lsec' },
      h(
        'div',
        { className: 'dtr-lsec-head' },
        h('h4', null, t('local.changed')),
        h(
          'span',
          { className: 'dtr-lsec-count' },
          (repo.changed || []).length
            ? repo.changed.length + (repo.numstat && repo.numstat.length ? ' · +' + totalAdd + ' −' + totalDel : '')
            : '0'
        )
      ),
      (repo.changed || []).length === 0
        ? h('p', { className: 'dtr-lzero' }, t('local.clean'))
        : h(
            'ul',
            { className: 'dtr-filelist' },
            repo.changed.map(function (c: any) {
              const st = stats[c.file] || {}
              return h(
                'li',
                { key: c.file, className: 'dtr-file' },
                h('span', { className: 'dtr-codechip ' + changeTone(c.code) }, codeLabel[c.code] || c.code || '?'),
                h('span', { className: 'dtr-file-name' }, c.file),
                st.add !== undefined
                  ? h(
                      'span',
                      { className: 'dtr-filediff' },
                      h('span', { className: 'plus' }, '+' + st.add),
                      h('span', { className: 'minus' }, '−' + st.del)
                    )
                  : null
              )
            })
          )
    ),
    repo.unpushed && repo.unpushed.length
      ? h(
          'div',
          { className: 'dtr-lsec' },
          h(
            'div',
            { className: 'dtr-lsec-head' },
            h('h4', null, t('local.unpushed')),
            h('span', { className: 'dtr-lsec-count' }, repo.unpushed.length)
          ),
          h(
            'ul',
            { className: 'dtr-commits' },
            repo.unpushed.map(function (c: any) {
              return h(
                'li',
                { key: c.sha },
                h('code', null, c.sha),
                h('span', { className: 'dtr-commit-subject' }, c.subject),
                h('span', { className: 'dtr-commit-meta' }, c.date)
              )
            })
          )
        )
      : null,
    h(
      'div',
      { className: 'dtr-lsec' },
      h(
        'div',
        { className: 'dtr-lsec-head' },
        h('h4', null, t('local.recent')),
        h('span', { className: 'dtr-lsec-count' }, (repo.commits || []).length)
      ),
      (repo.commits || []).length === 0
        ? h('p', { className: 'dtr-lzero' }, t('local.noCommits'))
        : h(
            'ul',
            { className: 'dtr-commits' },
            repo.commits.slice(0, 8).map(function (c: any) {
              return h(
                'li',
                { key: c.sha },
                h('code', null, c.sha),
                h('span', { className: 'dtr-commit-subject' }, c.subject),
                h('span', { className: 'dtr-commit-meta' }, c.date)
              )
            })
          )
    ),
    h(
      'div',
      { className: 'dtr-lsec' },
      h(
        'div',
        { className: 'dtr-lsec-head' },
        h('h4', null, t('local.branches')),
        h('span', { className: 'dtr-lsec-count' }, (repo.branches || []).length)
      ),
      h(
        'div',
        { className: 'dtr-branch-chips' },
        (repo.branches || []).map(function (b: any) {
          return h(
            'span',
            { key: b.name, className: 'dtr-branchchip' + (b.name === repo.branch ? ' current' : '') },
            b.name === repo.branch ? '● ' : '',
            b.name
          )
        })
      )
    ),
    h(
      'div',
      { className: 'dtr-lsec' },
      h('div', { className: 'dtr-lsec-head' }, h('h4', null, t('local.remote'))),
      repo.remote ? h('code', { className: 'dtr-remoteurl' }, repo.remote) : h('p', { className: 'dtr-lzero' }, t('local.remote.none'))
    ),
    h(LocalLinks, { dir: repo.dir })
  )
}
