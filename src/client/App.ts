import { PLATFORM_IDS } from '../shared/platforms-meta.ts'
/** Main hub page: local status + remote repository list + one detail column. */
import { h, React } from './h.ts'
import { api } from './api.ts'
import { t, NS, ZH, EN, setTranslate, locale } from './i18n.ts'
import { CSS } from './styles.ts'
import { LocalView, setLocalDesktopOpener } from './views/LocalView.ts'
import { IssuesView } from './views/IssuesView.ts'
import { MilestonesView } from './views/MilestonesView.ts'
import { PullsView } from './views/PullsView.ts'
import { TicketsView } from './views/TicketsView.ts'
import { setSessionOpener } from './ui-nav.ts'
import { InboxView } from './views/InboxView.ts'
import { MilestoneProgressView } from './views/MilestoneProgressView.ts'
import { WeeklyDigestView } from './views/WeeklyDigestView.ts'
import { TrackerSettingsSection } from './settings.ts'
import { platformName, EntryIcon, Glyph, Empty, Badge, ErrorBanner, PlatformBadge, projectKey, fieldValue } from './components/common.ts'

const PACKAGE = 'dsh-tracker'
const PANEL_ID = 'dsh-tracker'
const DICT_NS = NS

/** The main page: account status + repository list + one detail column. */
export function TrackerPage() {
  const statusHook = React.useState<any>(null)
  const status = statusHook[0]
  const setStatus = statusHook[1]
  const projectsHook = React.useState<any>(null)
  const projects = projectsHook[0]
  const setProjects = projectsHook[1]
  const errorHook = React.useState<any>(null)
  const error = errorHook[0]
  const setError = errorHook[1]
  const busyHook = React.useState<any>(false)
  const busy = busyHook[0]
  const setBusy = busyHook[1]
  const selectedHook = React.useState<any>(null)
  const selected = selectedHook[0]
  const setSelected = selectedHook[1]
  const modeHook = React.useState<any>('local')
  const mode = modeHook[0]
  const setMode = modeHook[1]
  const tickHook = React.useState<any>(0)
  const tick = tickHook[0]
  const setTick = tickHook[1]
  const tabHook = React.useState<any>('issues')
  const tab = tabHook[0]
  const setTab = tabHook[1]
  const searchHook = React.useState<any>('')
  const search = searchHook[0]
  const setSearch = searchHook[1]
  const platformFilterHook = React.useState<any>('all')
  const platformFilter = platformFilterHook[0]
  const setPlatformFilter = platformFilterHook[1]
  const projectsNoteHook = React.useState<any>(null)
  const projectsNote = projectsNoteHook[0]
  const setProjectsNote = projectsNoteHook[1]
  const projectPageHook = React.useState<any>(1)
  const projectPage = projectPageHook[0]
  const setProjectPage = projectPageHook[1]
  const projectMoreHook = React.useState<any>(false)
  const projectMore = projectMoreHook[0]
  const setProjectMore = projectMoreHook[1]
  const remoteLoadedHook = React.useState<any>(false)
  const remoteLoaded = remoteLoadedHook[0]
  const setRemoteLoaded = remoteLoadedHook[1]
  const pendingRemoteHook = React.useState<any>('')
  const pendingRemote = pendingRemoteHook[0]
  const setPendingRemote = pendingRemoteHook[1]
  const loadSeq = React.useRef<any>(0)
  const load = React.useCallback(
    function () {
      const seq = ++loadSeq.current
      setBusy(true)
      setError(null)
      setRemoteLoaded(true)
      Promise.all([api('status'), api('projects')])
        .then(function (results: any) {
          if (seq !== loadSeq.current) return
          setStatus(results[0])
          setProjects(results[1].items)
          setProjectPage(1)
          setProjectMore(!!(results[1].page && results[1].page.nextPage))
          const fails = results[1].failures || []
          setProjectsNote(
            fails.length
              ? t('projects.partial') +
                  ' ' +
                  fails
                    .map(function (f: any) {
                      return platformName(f.platform) + ': ' + f.message
                    })
                    .join('; ')
              : null
          )
          setSelected(function (prev: any) {
            if (prev) return prev
            if (!pendingRemote) return prev
            const hit = (results[1].items || []).filter(function (p: any) {
              return p.path === pendingRemote
            })[0]
            return hit || prev
          })
          setPendingRemote('')
          setBusy(false)
        })
        .catch(function (err: any) {
          if (seq !== loadSeq.current) return
          setError(err)
          setBusy(false)
        })
    },
    [pendingRemote]
  )
  // Local-first: GitHub/Gitee are only contacted after the user opens the remote tab.
  React.useEffect(
    function () {
      if (mode === 'remote' && !remoteLoaded) load()
    },
    [mode, remoteLoaded, load]
  )

  function loadMore() {
    if (busy) return
    const seq = ++loadSeq.current
    const next = projectPage + 1
    setBusy(true)
    api('projects?page=' + next)
      .then(function (result: any) {
        if (seq !== loadSeq.current) return
        setProjects(function (prev: any) {
          return (prev || []).concat(result.items || [])
        })
        setProjectPage(next)
        setProjectMore(!!(result.page && result.page.nextPage))
        setBusy(false)
      })
      .catch(function (err: any) {
        if (seq !== loadSeq.current) return
        setError(err)
        setBusy(false)
      })
  }

  const filtered = (projects || []).filter(function (p: any) {
    if (platformFilter !== 'all' && p.platform !== platformFilter) return false
    if (search && !p.path.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })
  const policy = status ? status.policy : { writeEnabled: false }
  const selectedWritable =
    policy.writeEnabled === true &&
    !!(policy.allowRepos && (policy.allowRepos.indexOf('*') >= 0 || policy.allowRepos.indexOf(selected ? selected.path : '') >= 0))
  const caps = selected && status && status.capabilities ? status.capabilities[selected.platform] : null
  function openRemoteForLocal(repo: any) {
    const hit = (projects || []).filter(function (p: any) {
      return p.platform === repo.platform && p.path === repo.slug
    })[0]
    if (hit) setSelected(hit)
    else setPendingRemote(repo.slug || '')
    setMode('remote')
    setTab('issues')
  }
  return h(
    'div',
    { className: 'dtr-root' },
    h('style', null, CSS),
    h(
      'div',
      { className: 'dtr-shell' },
      h(
        'div',
        { className: 'dtr-header' },
        h(
          'div',
          { className: 'dtr-heading' },
          h('span', { className: 'dtr-brand', 'aria-hidden': 'true' }, h(EntryIcon, { size: 24 })),
          h(
            'div',
            null,
            h('div', { className: 'dtr-eyebrow' }, 'DSH · Project tracker'),
            h('h2', { className: 'dtr-title' }, t('page.title')),
            h('div', { className: 'dtr-subtitle' }, t('page.subtitle'))
          )
        ),
        h(
          'div',
          { className: 'dtr-header-actions' },
          h(
            'button',
            {
              type: 'button',
              className: 'dtr-btn',
              onClick: function () {
                if (mode === 'local' || mode === 'tickets' || mode === 'inbox' || mode === 'review' || mode === 'milestones')
                  setTick(function (t: any) {
                    return t + 1
                  })
                else load()
              },
              disabled: mode === 'remote' && busy
            },
            h(Glyph, { name: 'refresh' }),
            t('refresh')
          )
        )
      ),
      h(
        'div',
        { className: 'dtr-modebar', role: 'tablist', 'aria-label': t('nav.groups') },
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': mode === 'local',
            className: 'dtr-modebtn dtr-modebtn-workspace' + (mode === 'local' ? ' active' : ''),
            onClick: function () {
              setMode('local')
            }
          },
          t('mode.local')
        ),
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': mode === 'remote',
            className: 'dtr-modebtn dtr-modebtn-workspace' + (mode === 'remote' ? ' active' : ''),
            onClick: function () {
              setMode('remote')
            }
          },
          t('mode.remote')
        ),
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': mode === 'milestones',
            className: 'dtr-modebtn dtr-modebtn-workspace' + (mode === 'milestones' ? ' active' : ''),
            onClick: function () {
              setMode('milestones')
            }
          },
          t('mode.milestones')
        ),
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': mode === 'tickets',
            className: 'dtr-modebtn dtr-modebtn-collab' + (mode === 'tickets' ? ' active' : ''),
            onClick: function () {
              setMode('tickets')
            }
          },
          t('mode.tickets')
        ),
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': mode === 'inbox',
            className: 'dtr-modebtn dtr-modebtn-collab' + (mode === 'inbox' ? ' active' : ''),
            onClick: function () {
              setMode('inbox')
            }
          },
          t('mode.inbox')
        ),
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': mode === 'review',
            className: 'dtr-modebtn dtr-modebtn-insight' + (mode === 'review' ? ' active' : ''),
            onClick: function () {
              setMode('review')
            }
          },
          t('mode.review')
        )
      ),
      mode === 'review'
        ? h(
            React.Fragment,
            null,
            h('div', { className: 'dtr-note', style: { marginBottom: '10px' } }, t('report.intro')),
            h(WeeklyDigestView, { tick: tick }),
            h(MilestoneProgressView, { tick: tick })
          )
        : mode === 'inbox'
          ? h(InboxView, { tick: tick })
          : mode === 'tickets'
            ? h(TicketsView, { tick: tick, onChanged: function () {} })
            : mode === 'local'
              ? h(LocalView, { tick: tick, onOpenRemote: openRemoteForLocal })
              : h(
                  React.Fragment,
                  null,
                  h(
                    'div',
                    { className: 'dtr-status' },
                    status
                      ? status.accounts.map(function (a: any) {
                          return h(
                            'span',
                            {
                              key: a.platform,
                              className: 'dtr-chip ' + (a.authenticated ? 'ok' : 'bad'),
                              title: a.login ? platformName(a.platform) + ' · ' + a.login : platformName(a.platform)
                            },
                            h('span', { className: 'dot' }),
                            platformName(a.platform),
                            a.authenticated ? '' : ' · ' + t('accounts.fail')
                          )
                        })
                      : null,
                    status && status.accounts.length === 0
                      ? h('span', { className: 'dtr-chip bad' }, h('span', { className: 'dot' }), t('accounts.none'))
                      : null,
                    h(
                      'span',
                      { className: 'dtr-chip ' + (policy.writeEnabled ? 'warn' : 'ok') },
                      h('span', { className: 'dot' }),
                      policy.writeEnabled ? t('policy.writable') : t('policy.readonly')
                    ),
                    policy.writeEnabled && policy.dryRun ? h('span', { className: 'dtr-chip warn' }, t('policy.dryrun')) : null
                  ),
                  h(
                    'div',
                    { className: 'dtr-platformbar', role: 'tablist', 'aria-label': t('projects.platform.nav') },
                    [{ value: 'all', label: t('projects.all') }]
                      .concat(
                        PLATFORM_IDS.map(function (id: any) {
                          return { value: id, label: platformName(id) }
                        })
                      )
                      .map(function (item: any) {
                        const count =
                          item.value === 'all'
                            ? (projects || []).length
                            : (projects || []).filter(function (p: any) {
                                return p.platform === item.value
                              }).length
                        return h(
                          'button',
                          {
                            key: item.value,
                            type: 'button',
                            role: 'tab',
                            'aria-selected': platformFilter === item.value,
                            className: 'dtr-platformbtn' + (platformFilter === item.value ? ' active' : ''),
                            onClick: function () {
                              setPlatformFilter(item.value)
                            }
                          },
                          h('span', { className: 'dtr-platformdot ' + item.value, 'aria-hidden': 'true' }),
                          h('span', { className: 'dtr-platformlabel' }, item.label),
                          h('span', { className: 'dtr-platformcount' }, String(count))
                        )
                      }),
                    h('span', { className: 'dtr-platformhint' }, t('projects.loaded.hint'))
                  ),
                  h(ErrorBanner, { error: error }),
                  h(
                    'div',
                    { className: 'dtr-grid' },
                    h(
                      'div',
                      { className: 'dtr-card dtr-repos-card' },
                      h('h3', null, t('projects')),
                      h('input', {
                        className: 'dtr-input',
                        placeholder: t('projects.search'),
                        value: search,
                        onChange: function (e: any) {
                          setSearch(fieldValue(e))
                        },
                        'aria-label': t('projects.search'),
                        style: { marginBottom: '10px' }
                      }),
                      projectsNote ? h('div', { className: 'dtr-note' }, projectsNote) : null,
                      projects === null
                        ? error
                          ? h(Empty, { icon: 'inbox' }, t('projects.failed'))
                          : h(Empty, { loading: true }, t('loading'))
                        : filtered.length === 0
                          ? h(Empty, { icon: 'inbox' }, t('projects.empty'))
                          : h(
                              'div',
                              { className: 'dtr-repos' },
                              (platformFilter === 'all'
                                ? PLATFORM_IDS.reduce(function (acc: any[], id: any) {
                                    const group = filtered.filter(function (p: any) {
                                      return p.platform === id
                                    })
                                    return group.length ? acc.concat([{ id: id, label: platformName(id), items: group }]) : acc
                                  }, [])
                                : [{ id: platformFilter, label: platformName(platformFilter), items: filtered }]
                              ).map(function (group: any) {
                                return h(
                                  'div',
                                  { key: group.id, className: 'dtr-repogroup' },
                                  h('div', { className: 'dtr-repogroup-head' }, group.label, h('span', null, String(group.items.length))),
                                  group.items.map(function (p: any) {
                                    const active = selected && projectKey(selected) === projectKey(p)
                                    return h(
                                      'button',
                                      {
                                        key: projectKey(p),
                                        type: 'button',
                                        className: 'dtr-repo' + (active ? ' active' : ''),
                                        'aria-pressed': !!active,
                                        onClick: function () {
                                          setSelected(p)
                                          setError(null)
                                        }
                                      },
                                      h('div', { className: 'name' }, p.path, p.private ? h(Badge, null, t('projects.private')) : null),
                                      h(
                                        'div',
                                        { className: 'meta' },
                                        h('span', { className: 'dtr-badge ' + p.platform }, platformName(p.platform)),
                                        h(
                                          'span',
                                          { className: 'dtr-branch' },
                                          h(Glyph, { name: 'branch', size: 12 }),
                                          p.defaultBranch || ''
                                        )
                                      )
                                    )
                                  })
                                )
                              }),
                              projectMore
                                ? h(
                                    'button',
                                    {
                                      type: 'button',
                                      className: 'dtr-btn',
                                      onClick: loadMore,
                                      disabled: busy,
                                      style: { marginTop: '10px' }
                                    },
                                    t('projects.more')
                                  )
                                : null
                            )
                    ),
                    h(
                      'div',
                      { className: 'dtr-card dtr-main' },
                      selected
                        ? h(
                            'div',
                            null,
                            h(
                              'div',
                              { className: 'dtr-detail-head dtr-repo-head' },
                              h('div', { className: 'dtr-repo-title' }, selected.path),
                              h(PlatformBadge, { platform: selected.platform }),
                              selected.webUrl
                                ? h(
                                    'a',
                                    { href: selected.webUrl, target: '_blank', rel: 'noreferrer', 'aria-label': 'GitHub / Gitee ↗' },
                                    h(Glyph, { name: 'external', size: 14 })
                                  )
                                : null
                            ),
                            !policy.writeEnabled
                              ? h('div', { className: 'dtr-note' }, t('write.disabled'))
                              : !selectedWritable
                                ? h('div', { className: 'dtr-note' }, t('write.not.allowed'))
                                : null,
                            mode === 'milestones'
                              ? h('div', { className: 'dtr-note' }, t('milestone.entry.hint'))
                              : h('div', { className: 'dtr-note' }, t('remote.milestone.hint')),
                            mode === 'milestones'
                              ? null
                              : h(
                                  'div',
                                  { className: 'dtr-tabs', role: 'tablist', style: { marginTop: '12px', marginBottom: '14px' } },
                                  [
                                    ['issues', t('tabs.issues'), 'issue'],
                                    ['pulls', t('tabs.pulls'), 'pull']
                                  ].map(function (item: any) {
                                    return h(
                                      'button',
                                      {
                                        key: item[0],
                                        type: 'button',
                                        role: 'tab',
                                        'aria-selected': tab === item[0],
                                        className: 'dtr-tab' + (tab === item[0] ? ' active' : ''),
                                        onClick: function () {
                                          setTab(item[0])
                                        }
                                      },
                                      h(Glyph, { name: item[2] }),
                                      item[1]
                                    )
                                  })
                                ),
                            mode === 'milestones'
                              ? h(MilestonesView, {
                                  key: projectKey(selected),
                                  project: selected,
                                  writeEnabled: selectedWritable,
                                  caps: caps
                                })
                              : tab === 'issues'
                                ? h(IssuesView, {
                                    key: projectKey(selected),
                                    project: selected,
                                    writeEnabled: selectedWritable,
                                    caps: caps
                                  })
                                : h(PullsView, { key: projectKey(selected), project: selected, writeEnabled: selectedWritable, caps: caps })
                          )
                        : h(Empty, { icon: 'inbox' }, t('projects.select'))
                    )
                  )
                )
    )
  )
}

export function factory(_require: any) {
  return {
    name: PACKAGE + '-client',
    inject: ['slots', 'layout', 'locale'],
    apply: function (ctx: any) {
      const disposers: any[] = []
      // Official DSH locale service: own one namespace, baseline zh/en dictionaries required.
      disposers.push(ctx.effect(() => ctx.locale.register(DICT_NS, { zh: ZH, en: EN }), 'dsh-tracker: dictionaries'))
      setTranslate(ctx.locale.bind(DICT_NS))
      locale.tag = ctx.locale.getLocale().active
      disposers.push(
        ctx.effect(
          () =>
            ctx.on('locale/change', (snap: any) => {
              locale.tag = snap.active
            }),
          'dsh-tracker: locale listener'
        )
      )
      disposers.push(
        ctx.slots.inject('sidebar.panellist', function () {
          return ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 41,
              label: function () {
                return t('entry.label')
              },
              locale: DICT_NS
            },
            EntryIcon
          )
        })
      )
      disposers.push(
        ctx.slots.inject('main', function () {
          return ctx.slots.register({ name: 'main', key: PANEL_ID, locale: DICT_NS }, TrackerPage)
        })
      )
      // One page in the official DSH Settings shell: tokens and governance policy.
      disposers.push(
        ctx.slots.inject('settings.section', function () {
          return ctx.slots.register(
            {
              name: 'settings.section',
              id: PANEL_ID,
              order: 60,
              label: function () {
                return t('settings.nav')
              },
              locale: DICT_NS,
              module: PACKAGE
            },
            TrackerSettingsSection
          )
        })
      )
      disposers.push(
        ctx.slots.inject('settings.section.icon', function () {
          return ctx.slots.register(
            {
              name: 'settings.section.icon',
              id: PANEL_ID,
              order: 60,
              label: function () {
                return t('settings.nav')
              },
              locale: DICT_NS,
              module: PACKAGE
            },
            EntryIcon
          )
        })
      )
      // Optional: DSH's official desktop opener for "open in file manager". When the
      // composition has no desktopFiles service, the button reports unsupported — the
      // page still works (copy path is pure browser clipboard).
      try {
        if (typeof ctx.inject === 'function') {
          ctx.inject(['remote.desktopFiles'], function (child: any) {
            try {
              const svc = child && child.remote && child.remote.desktopFiles
              if (svc && typeof svc.open === 'function') {
                setLocalDesktopOpener(svc)
                if (typeof child.effect === 'function')
                  child.effect(function () {
                    return function () {
                      setLocalDesktopOpener(null)
                    }
                  }, 'dsh-tracker: desktop opener')
              }
            } catch (err) {}
          })
        }
      } catch (err) {}
      // Optional: DSH client workspace navigation (openSession) for jumping to the Router session.
      try {
        if (typeof ctx.inject === 'function') {
          ctx.inject(['uiWorkspace'], function (child: any) {
            try {
              const svc = child && child.uiWorkspace
              if (svc && typeof svc.openSession === 'function') {
                setSessionOpener(function (id: string) {
                  return svc.openSession(id)
                })
                if (typeof child.effect === 'function')
                  child.effect(function () {
                    return function () {
                      setSessionOpener(null)
                    }
                  }, 'dsh-tracker: session opener')
              }
            } catch (err) {}
          })
        }
      } catch (err) {}
      ctx.effect(function () {
        return function () {
          for (let i = 0; i < disposers.length; i++) {
            try {
              disposers[i]()
            } catch (err) {}
          }
        }
      }, 'dsh-tracker: slots')
    }
  }
}
