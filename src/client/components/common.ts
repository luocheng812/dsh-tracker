/**
 * Local UI atoms (copied-and-adapted, NOT a runtime import).
 *
 * DSH's official `references/practices.md` forbids `require('@deepseek-ai/dsh-client-ui-primitives')`
 * or any other Harness Client package at runtime (they change without notice and a throwing
 * component blanks the slot entry). The prescribed pattern is to copy markup/CSS/behavior,
 * rename classes under this plugin's `dtr-` prefix, keep only `--dsw-alias-*` token references,
 * and keep the behaviors users rely on.
 *
 * Source attribution: @deepseek-ai/dsh-client-ui-primitives@0.3.0-rc.4 (MIT),
 * `src/client/{SegmentedControl,SegmentedTabs,Tag,Pill,StateDot,Button,Switch,Input,use-clipboard-copy,focus}.ts(x)`.
 * Aligned behaviors: `role="switch"` + `aria-checked` (Switch), `role="tablist"/"tab"`
 * + `aria-selected` (SegmentedTabs), clipboard copy with fallback (use-clipboard-copy).
 * The genuine open-source dependency is React, supplied by the DSH client module table
 * (`require('react')`); third-party UI kits cannot be loaded by a Client bundle.
 */
/** Shared UI primitives: icons, badges, placeholders, segmented tabs, pager and comment list. */
import { h, React } from '../h.ts'
import { api, withParams } from '../api.ts'
import { t, stateLabel, pageLabel, isEnglish } from '../i18n.ts'
import { platformLabel } from '../../shared/platforms-meta.ts'
import type { CapabilityMap } from '../types.ts'

export function EntryIcon(props: { size?: number }) {
  const size = typeof props.size === 'number' ? props.size : 18
  return h(
    'svg',
    {
      viewBox: '0 0 24 24',
      width: size,
      height: size,
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.7,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': 'true',
      focusable: 'false'
    },
    h('rect', { key: 1, x: 3, y: 4, width: 18, height: 16, rx: 3 }),
    h('path', { key: 2, d: 'M3 9h18' }),
    h('path', { key: 3, d: 'M8 13h3M8 16h6' }),
    h('circle', { key: 4, cx: 17.5, cy: 6.5, r: 0.6, fill: 'currentColor' })
  )
}

export function Glyph(props: { size?: number; name: string }) {
  const size = typeof props.size === 'number' ? props.size : 14
  const name = props.name
  let kids: any[] = []
  if (name === 'refresh') kids = [h('path', { key: 1, d: 'M20 11a8 8 0 1 0-2.2 6.4' }), h('path', { key: 2, d: 'M20 4.5V11h-6.5' })]
  else if (name === 'plus') kids = [h('path', { key: 1, d: 'M12 5v14M5 12h14' })]
  else if (name === 'search') kids = [h('circle', { key: 1, cx: 10.8, cy: 10.8, r: 6.3 }), h('path', { key: 2, d: 'M15.6 15.6L20.5 20.5' })]
  else if (name === 'comment') kids = [h('path', { key: 1, d: 'M20 11.6a7.4 7.4 0 0 1-10.4 6.7L4.5 19.6l1.4-4.7A7.4 7.4 0 1 1 20 11.6z' })]
  else if (name === 'issue')
    kids = [
      h('circle', { key: 1, cx: 12, cy: 12, r: 8.2 }),
      h('circle', { key: 2, cx: 12, cy: 12, r: 2.2, fill: 'currentColor', stroke: 'none' })
    ]
  else if (name === 'milestone')
    kids = [h('path', { key: 1, d: 'M5.5 21V3.5' }), h('path', { key: 2, d: 'M5.5 4.5h11.2l-2.1 3.3 2.1 3.3H5.5' })]
  else if (name === 'pull')
    kids = [
      h('circle', { key: 1, cx: 6.5, cy: 6, r: 2.2 }),
      h('circle', { key: 2, cx: 6.5, cy: 18, r: 2.2 }),
      h('circle', { key: 3, cx: 17.5, cy: 18, r: 2.2 }),
      h('path', { key: 4, d: 'M6.5 8.2v7.6M17.5 15.8V8a2 2 0 0 0-2-2h-4.2M9.3 3.8L7.2 6l2.1 2.2' })
    ]
  else if (name === 'back') kids = [h('path', { key: 1, d: 'M14.5 5.5L8 12l6.5 6.5' })]
  else if (name === 'external')
    kids = [h('path', { key: 1, d: 'M10 5H5.5v13.5H19V14' }), h('path', { key: 2, d: 'M14.5 4.5h5v5M19.5 4.5L11 13' })]
  else if (name === 'branch')
    kids = [
      h('circle', { key: 1, cx: 7, cy: 5.5, r: 2.1 }),
      h('circle', { key: 2, cx: 7, cy: 18.5, r: 2.1 }),
      h('circle', { key: 3, cx: 17, cy: 8, r: 2.1 }),
      h('path', { key: 4, d: 'M7 7.6v8.8M17 10.1v.9a4 4 0 0 1-4 4H9' })
    ]
  else if (name === 'inbox')
    kids = [h('path', { key: 1, d: 'M4 13.5L6.4 5h11.2L20 13.5V19H4z' }), h('path', { key: 2, d: 'M4 13.5h4.2l1.4 2.8h4.8l1.4-2.8H20' })]
  else if (name === 'push')
    kids = [h('path', { key: 1, d: 'M12 15.5V4.5M7.5 9L12 4.5 16.5 9' }), h('path', { key: 2, d: 'M5 15.5v3h14v-3' })]
  else if (name === 'review') kids = [h('circle', { key: 1, cx: 12, cy: 12, r: 8.2 }), h('path', { key: 2, d: 'M8.2 12.3l2.6 2.6 5-5.2' })]
  else if (name === 'merge')
    kids = [
      h('circle', { key: 1, cx: 6.5, cy: 6, r: 2.2 }),
      h('circle', { key: 2, cx: 6.5, cy: 18, r: 2.2 }),
      h('circle', { key: 3, cx: 17.5, cy: 18, r: 2.2 }),
      h('path', { key: 4, d: 'M6.5 8.2v7.6M17.5 15.8V9.5a3.5 3.5 0 0 0-3.5-3.5h-4' }),
      h('path', { key: 5, d: 'M12 3.5L9.5 6 12 8.5' })
    ]
  else if (name === 'check') kids = [h('path', { key: 1, d: 'M4.5 12.5l4.6 4.6L19.5 6.6' })]
  return h(
    'svg',
    {
      className: 'dtr-glyph',
      viewBox: '0 0 24 24',
      width: size,
      height: size,
      fill: 'none',
      stroke: 'currentColor',
      strokeWidth: 1.7,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'aria-hidden': 'true',
      focusable: 'false'
    },
    kids
  )
}

/** Empty / loading placeholder. Loading gets a spinner; empty gets a quiet icon. */
export function Empty(props: { loading?: boolean; icon?: string; children?: any }) {
  if (props.loading)
    return h(
      'div',
      { className: 'dtr-empty dtr-loading', role: 'status' },
      h('span', { className: 'dtr-spinner', 'aria-hidden': 'true' }),
      h('span', { className: 'dtr-empty-text' }, props.children)
    )
  return h(
    'div',
    { className: 'dtr-empty' },
    h('span', { className: 'dtr-empty-icon', 'aria-hidden': 'true' }, h(Glyph, { name: props.icon || 'inbox', size: 20 })),
    h('span', { className: 'dtr-empty-text' }, props.children)
  )
}

/** State label with a quiet status dot, tone-driven by the state value. */
export function StateMark(props: { state?: string; children?: any }) {
  return h(
    'span',
    { className: 'dtr-state s-' + String(props.state || 'idle').toLowerCase() },
    h('span', { className: 'dtr-state-dot', 'aria-hidden': 'true' }),
    props.children
  )
}

export function Badge(props: { tone?: string; children?: any }) {
  return h('span', { className: 'dtr-badge ' + (props.tone || '') }, props.children)
}

export function ErrorBanner(props: { error?: any }) {
  if (!props.error) return null
  return h('div', { className: 'dtr-error', role: 'alert' }, String(props.error.message || props.error))
}

/** Platform display name; 工蜂 is shown as Gongfeng in the English UI. */
export function platformName(id: string): string {
  return id === 'gongfeng' && isEnglish() ? 'Gongfeng' : platformLabel(id)
}

export function PlatformBadge(props: { platform: string }) {
  return h(Badge, { tone: props.platform }, platformName(props.platform))
}

/** A tiny segmented filter: [{value,label,active}], onChange(value). */
export function Segmented(props: {
  options: { value: any; label: any; active?: boolean }[]
  onChange: (value: any) => void
  busy?: boolean
}) {
  return h(
    'div',
    { className: 'dtr-tabs', role: 'tablist' },
    props.options.map(function (opt) {
      return h(
        'button',
        {
          key: String(opt.value),
          type: 'button',
          role: 'tab',
          'aria-selected': opt.active,
          disabled: props.busy,
          className: 'dtr-tab' + (opt.active ? ' active' : ''),
          onClick: function () {
            props.onChange(opt.value)
          }
        },
        opt.label
      )
    })
  )
}

/** Capability lookup from /status; an older host without capabilities falls back to showing the control. */
export function hasCap(caps: CapabilityMap | null | undefined, group: keyof CapabilityMap, name: string): boolean {
  if (!caps) return true
  const list = caps[group]
  if (!list) return false
  if (Array.isArray(list)) return list.indexOf(name) !== -1
  return (list as Record<string, unknown>)[name] === true
}

/** Milestone due date is required only where the platform's capability says so. */
export function milestoneDueRequired(caps: CapabilityMap | null | undefined): boolean {
  if (!caps) return false
  return hasCap(caps, 'milestones', 'dueRequired')
}

/** Locator for inline review comments: diff position where the platform declares it, otherwise line. */
export function reviewLocator(caps: CapabilityMap | null | undefined, platform: string): 'position' | 'line' {
  if (caps && (caps.reviewCommentPosition === true || hasCap(caps, 'pulls', 'reviewCommentPosition'))) return 'position'
  return platform === 'gitee' ? 'position' : 'line'
}

/** Previous / next cursor for a paginated list. page = {number, nextPage}; total is optional. */
export function Pager(props: {
  page?: { number?: number; nextPage?: number | null; total?: number | null } | null
  busy?: boolean
  onPage: (page: number) => void
}) {
  const pg = props.page || { number: 1, nextPage: null }
  const num = pg.number || 1
  if (num <= 1 && !pg.nextPage) return null
  return h(
    'div',
    { className: 'dtr-pager' },
    h(
      'button',
      {
        type: 'button',
        className: 'dtr-btn',
        disabled: props.busy || num <= 1,
        onClick: function () {
          props.onPage(num - 1)
        }
      },
      '← ' + t('page.prev')
    ),
    h('span', { className: 'dtr-pageinfo' }, pageLabel(num) + (pg.total !== null && pg.total !== undefined ? ' · ' + pg.total : '')),
    h(
      'button',
      {
        type: 'button',
        className: 'dtr-btn',
        disabled: props.busy || !pg.nextPage,
        onClick: function () {
          props.onPage(num + 1)
        }
      },
      t('page.next') + ' →'
    )
  )
}

/** Conversation comments for an issue or a pull request, with load-more paging. */
export function Comments(props: {
  kind: 'issue' | 'pull'
  platform: string
  project: string
  number: number
  caps?: CapabilityMap | null
  count?: number | null
  reloadToken?: number
}) {
  const dataHook = React.useState<any>(null)
  const data = dataHook[0]
  const setData = dataHook[1]
  const errorHook = React.useState<any>(null)
  const error = errorHook[0]
  const setError = errorHook[1]
  const busyHook = React.useState<any>(false)
  const busy = busyHook[0]
  const setBusy = busyHook[1]
  const path = props.kind === 'pull' ? 'pull/comments' : 'issue/comments'

  const load = React.useCallback(
    function (pageNum: number, append: boolean) {
      setBusy(true)
      setError(null)
      api(withParams(path, { platform: props.platform, project: props.project, number: props.number, page: pageNum, limit: 30 }))
        .then(function (value: any) {
          setBusy(false)
          if (append) {
            setData(function (prev: any) {
              return {
                items: (prev ? prev.items : []).concat(value.items),
                page: { number: pageNum, nextPage: value.page.nextPage, total: value.page.total }
              }
            })
          } else {
            setData({ items: value.items, page: { number: pageNum, nextPage: value.page.nextPage, total: value.page.total } })
          }
        })
        .catch(function (err: any) {
          setError(err)
          setBusy(false)
        })
    },
    [path, props.platform, props.project, props.number]
  )

  React.useEffect(
    function () {
      setData(null)
      load(1, false)
    },
    [load, props.reloadToken]
  )

  if (props.caps && !hasCap(props.caps, props.kind === 'pull' ? 'pulls' : 'issues', 'comments')) return null
  return h(
    'div',
    { className: 'dtr-comments' },
    h(
      'h3',
      { style: { fontSize: '13px', margin: '14px 0 8px' } },
      h(Glyph, { name: 'comment', size: 14 }),
      ' ',
      t('comments') + (typeof props.count === 'number' ? ' (' + props.count + ')' : '')
    ),
    h(ErrorBanner, { error: error }),
    data && data.items.length === 0 ? h(Empty, { icon: 'comment' }, t('comments.empty')) : null,
    data
      ? data.items.map(function (c: any) {
          return h(
            'div',
            { key: c.id, className: 'dtr-comment' },
            h(
              'div',
              { className: 'dtr-kv' },
              c.author ? h('span', { style: { fontWeight: 600 } }, c.author.login) : null,
              c.createdAt ? h('span', null, shortTime(c.createdAt)) : null,
              c.path ? h('span', null, c.path) : null,
              c.webUrl
                ? h(
                    'a',
                    { href: c.webUrl, target: '_blank', rel: 'noreferrer', 'aria-label': 'GitHub / Gitee ↗' },
                    h(Glyph, { name: 'external', size: 13 })
                  )
                : null
            ),
            h('div', { className: 'dtr-prose' }, c.body)
          )
        })
      : null,
    data && data.page.nextPage
      ? h(
          'div',
          { className: 'dtr-row-actions' },
          h(
            'button',
            {
              type: 'button',
              className: 'dtr-btn',
              disabled: busy,
              onClick: function () {
                load(data.page.nextPage, true)
              }
            },
            t('comments.more')
          )
        )
      : null
  )
}

export function projectKey(p: { platform: string; path: string }): string {
  return p.platform + '|' + p.path
}

export function shortTime(value: any): string {
  if (!value) return ''
  const d = new Date(value)
  if (isNaN(d.getTime())) return String(value)
  const now = Date.now()
  const diff = now - d.getTime()
  const day = 86400000
  if (diff >= 0 && diff < day) return Math.max(1, Math.round(diff / 3600000)) + (isEnglish() ? 'h ago' : ' 小时前')
  if (diff >= day && diff < day * 60) return Math.round(diff / day) + (isEnglish() ? 'd ago' : ' 天前')
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

export function fieldValue(event: any): string {
  return event && event.target ? event.target.value : ''
}
export function fieldChecked(event: any): boolean {
  return !!(event && event.target && event.target.checked)
}

/**
 * Local path / Markdown copy: clipboard API with a textarea + execCommand fallback.
 * Copied behavior from @deepseek-ai/dsh-client-ui-primitives@0.3.0-rc.4 `src/client/use-clipboard-copy.ts`
 * (official primitives are MIT; runtime imports of Harness Client packages are forbidden).
 */
export function copyLocalPath(dir: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(dir).then(
        function () {
          return true
        },
        function () {
          return false
        }
      )
    }
  } catch (err) {}
  try {
    const ta = document.createElement('textarea')
    ta.value = dir
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return Promise.resolve(!!ok)
  } catch (err) {
    return Promise.resolve(false)
  }
}

export { stateLabel }
