/** Pull requests tab: list, create, detail with diff/comments, review, merge, close/reopen. */
import { h, React } from '../h.ts'
import { api, withParams } from '../api.ts'
import { t, stateLabel, isEnglish } from '../i18n.ts'
import {
  Glyph,
  Empty,
  StateMark,
  Badge,
  ErrorBanner,
  PlatformBadge,
  Segmented,
  hasCap,
  reviewLocator,
  Pager,
  Comments,
  shortTime,
  fieldValue,
  fieldChecked
} from '../components/common.ts'

export function PullsView(props: any) {
  const project = props.project
  const platform = project.platform
  const path = project.path
  const caps = props.caps
  const stateHook = React.useState<any>('open')
  const state = stateHook[0]
  const setState = stateHook[1]
  const pageHook = React.useState<any>(1)
  const page = pageHook[0]
  const setPage = pageHook[1]
  const listHook = React.useState<any>(null)
  const list = listHook[0]
  const setList = listHook[1]
  const errorHook = React.useState<any>(null)
  const error = errorHook[0]
  const setError = errorHook[1]
  const busyHook = React.useState<any>(false)
  const busy = busyHook[0]
  const setBusy = busyHook[1]
  const selectedHook = React.useState<any>(null)
  const selected = selectedHook[0]
  const setSelected = selectedHook[1]
  const detailHook = React.useState<any>(null)
  const detail = detailHook[0]
  const setDetail = detailHook[1]
  const diffHook = React.useState<any>(null)
  const diff = diffHook[0]
  const setDiff = diffHook[1]
  const commentHook = React.useState<any>('')
  const comment = commentHook[0]
  const setComment = commentHook[1]
  const methodHook = React.useState<any>('merge')
  const method = methodHook[0]
  const setMethod = methodHook[1]
  const deleteHook = React.useState<any>(false)
  const deleteBranch = deleteHook[0]
  const setDeleteBranch = deleteHook[1]
  const reviewHook = React.useState<any>('')
  const reviewBody = reviewHook[0]
  const setReviewBody = reviewHook[1]
  const noticeHook = React.useState<any>(null)
  const notice = noticeHook[0]
  const setNotice = noticeHook[1]
  const reloadHook = React.useState<any>(0)
  const reloadToken = reloadHook[0]
  const setReloadToken = reloadHook[1]
  const showFormHook = React.useState<any>(false)
  const showForm = showFormHook[0]
  const setShowForm = showFormHook[1]
  const createHook = React.useState<any>({ title: '', head: '', base: '', body: '', draft: false })
  const createDraft = createHook[0]
  const setCreateDraft = createHook[1]
  const checksHook = React.useState<any>(null)
  const checks = checksHook[0]
  const setChecks = checksHook[1]
  const reviewCommentsHook = React.useState<any>(null)
  const reviewComments = reviewCommentsHook[0]
  const setReviewComments = reviewCommentsHook[1]
  const reviewsHook = React.useState<any>(null)
  const reviews = reviewsHook[0]
  const setReviews = reviewsHook[1]
  const readinessHook = React.useState<any>(null)
  const readiness = readinessHook[0]
  const setReadiness = readinessHook[1]
  const inlinePathHook = React.useState<any>('')
  const inlinePath = inlinePathHook[0]
  const setInlinePath = inlinePathHook[1]
  const inlineLineHook = React.useState<any>('')
  const inlineLine = inlineLineHook[0]
  const setInlineLine = inlineLineHook[1]
  const inlineBodyHook = React.useState<any>('')
  const inlineBody = inlineBodyHook[0]
  const setInlineBody = inlineBodyHook[1]

  const loadSeq = React.useRef<any>(0)
  const load = React.useCallback(
    function () {
      const seq = ++loadSeq.current
      setBusy(true)
      setError(null)
      api(withParams('pulls', { platform: platform, project: path, state: state, page: page, limit: 25 }))
        .then(function (result: any) {
          if (seq !== loadSeq.current) return
          setList(result)
          setBusy(false)
        })
        .catch(function (err: any) {
          if (seq !== loadSeq.current) return
          setError(err)
          setBusy(false)
        })
    },
    [platform, path, state, page]
  )
  React.useEffect(
    function () {
      load()
    },
    [load]
  )
  React.useEffect(
    function () {
      setSelected(null)
      setDetail(null)
      setDiff(null)
      setShowForm(false)
      setPage(1)
      setNotice(null)
      setChecks(null)
      setReviewComments(null)
      setReviews(null)
    },
    [platform, path]
  )

  const openSeq = React.useRef<any>(0)
  function openPull(pull: any) {
    const seq = ++openSeq.current
    setSelected(pull.number)
    setDetail(null)
    setDiff(null)
    setNotice(null)
    setError(null)
    setReloadToken(function (n: any) {
      return n + 1
    })
    api(withParams('pull', { platform: platform, project: path, number: pull.number }))
      .then(function (full: any) {
        if (seq === openSeq.current) setDetail(full)
      })
      .catch(function (err: any) {
        if (seq === openSeq.current) setError(err)
      })
    api(withParams('pull/diff', { platform: platform, project: path, number: pull.number }))
      .then(function (d: any) {
        if (seq === openSeq.current) setDiff(d)
      })
      .catch(function (err: any) {
        if (seq === openSeq.current) setDiff({ patch: '', error: err.message })
      })
    setChecks(null)
    setReviewComments(null)
    setReviews(null)
    setReadiness(null)
    if (hasCap(caps, 'pulls', 'readiness')) {
      api(withParams('pull/readiness', { platform: platform, project: path, number: pull.number }))
        .then(function (r: any) {
          if (seq === openSeq.current) setReadiness(r)
        })
        .catch(function (err: any) {
          if (seq === openSeq.current) setReadiness({ error: err.message })
        })
    }
    if (hasCap(caps, 'pulls', 'checks')) {
      api(withParams('pull/checks', { platform: platform, project: path, number: pull.number }))
        .then(function (c: any) {
          if (seq === openSeq.current) setChecks(c)
        })
        .catch(function (err: any) {
          if (seq === openSeq.current) setChecks({ state: 'none', checks: [], error: err.message })
        })
    }
    if (hasCap(caps, 'pulls', 'reviewComments')) {
      api(withParams('pull/review-comments', { platform: platform, project: path, number: pull.number, limit: 100 }))
        .then(function (c: any) {
          if (seq === openSeq.current) setReviewComments(c)
        })
        .catch(function (err: any) {
          if (seq === openSeq.current) setReviewComments({ items: [], error: err.message })
        })
    }
    if (hasCap(caps, 'pulls', 'reviews')) {
      api(withParams('pull/reviews', { platform: platform, project: path, number: pull.number }))
        .then(function (c: any) {
          if (seq === openSeq.current) setReviews(c)
        })
        .catch(function (err: any) {
          if (seq === openSeq.current) setReviews({ items: [], error: err.message })
        })
    }
  }

  function runAction(pathName: any, payload: any, confirmText: any) {
    if (confirmText && typeof window !== 'undefined' && window.confirm && !window.confirm(confirmText)) return
    setBusy(true)
    setError(null)
    api(pathName, { method: 'POST', body: Object.assign({ platform: platform, project: path, number: selected }, payload) })
      .then(function (result: any) {
        setBusy(false)
        openPull({ number: selected })
        load()
        if (pathName === 'pull/merge') {
          if (result && result.warning) setNotice(result.warning)
          else if (result && result.merged === false) setNotice(result.message || t('error'))
        }
      })
      .catch(function (err: any) {
        setError(err)
        setBusy(false)
      })
  }

  function submitInline() {
    if (selected === null || !inlineBody.trim() || !inlinePath.trim()) return
    const lineNum = Number(inlineLine)
    if (!Number.isFinite(lineNum) || lineNum < 1) {
      setError(new Error(t('pulls.reviewComments.locator')))
      return
    }
    setBusy(true)
    setError(null)
    const payload: any = { platform: platform, project: path, number: selected, body: inlineBody, path: inlinePath.trim() }
    if (reviewLocator(caps, platform) === 'position') payload.position = lineNum
    else payload.line = lineNum
    api('pull/review-comment', { method: 'POST', body: payload })
      .then(function () {
        setBusy(false)
        setInlineBody('')
        openPull({ number: selected })
        setNotice(t('pulls.reviewComments.saved'))
      })
      .catch(function (err: any) {
        setError(err)
        setBusy(false)
      })
  }
  function submitCreate() {
    if (!createDraft.title.trim() || !createDraft.head.trim() || !createDraft.base.trim()) {
      setError(new Error(t('pulls.title') + ' / ' + t('pulls.head') + ' / ' + t('pulls.base') + ' ' + t('error')))
      return
    }
    setBusy(true)
    setError(null)
    api('pull/create', {
      method: 'POST',
      body: {
        platform: platform,
        project: path,
        title: createDraft.title.trim(),
        head: createDraft.head.trim(),
        base: createDraft.base.trim(),
        body: createDraft.body,
        draft: createDraft.draft === true
      }
    })
      .then(function (created: any) {
        setBusy(false)
        setShowForm(false)
        setCreateDraft({ title: '', head: '', base: project.defaultBranch || '', body: '', draft: false })
        load()
        if (created && created.number) openPull(created)
      })
      .catch(function (err: any) {
        setError(err)
        setBusy(false)
      })
  }

  function submitComment() {
    if (!comment.trim() || selected === null) return
    setBusy(true)
    setError(null)
    api('pull/comment', { method: 'POST', body: { platform: platform, project: path, number: selected, body: comment } })
      .then(function () {
        setComment('')
        setBusy(false)
        setReloadToken(function (n: any) {
          return n + 1
        })
        if (selected !== null) openPull({ number: selected })
      })
      .catch(function (err: any) {
        setError(err)
        setBusy(false)
      })
  }

  if (selected !== null) {
    const pull =
      detail ||
      (list &&
        list.items.find(function (p: any) {
          return p.number === selected
        })) ||
      null
    const isOpen = !!pull && pull.state === 'open'
    const headMissing = !!pull && !(pull.head && pull.head.sha)
    const canReview = props.writeEnabled && isOpen && hasCap(caps, 'pulls', 'review')
    const canMerge = props.writeEnabled && isOpen && hasCap(caps, 'pulls', 'merge')
    const canClose = props.writeEnabled && isOpen && hasCap(caps, 'pulls', 'close')
    const canReopen = props.writeEnabled && !!pull && pull.state === 'closed' && hasCap(caps, 'pulls', 'reopen')
    const canReady = props.writeEnabled && isOpen && !!pull && pull.isDraft === true && hasCap(caps, 'pulls', 'ready')
    const canComment = props.writeEnabled && hasCap(caps, 'pulls', 'comment')
    const verdictIds: string[] =
      caps && Array.isArray(caps.reviewVerdicts)
        ? caps.reviewVerdicts
        : platform === 'gitee'
          ? ['force']
          : platform === 'gongfeng'
            ? ['approve', 'request_changes', 'deny', 'comment']
            : ['approve', 'request_changes', 'comment']
    const verdicts = verdictIds.map(function (id: string) {
      return [id, t('pulls.review.' + id) === 'pulls.review.' + id ? id : t('pulls.review.' + id)]
    })
    return h(
      'div',
      { className: 'dtr-detail dtr-pull-detail' },
      h(
        'div',
        { className: 'dtr-detail-head' },
        h(
          'button',
          {
            type: 'button',
            className: 'dtr-btn',
            onClick: function () {
              setSelected(null)
              setDetail(null)
              setDiff(null)
              setError(null)
              setNotice(null)
            }
          },
          h(Glyph, { name: 'back' }),
          t('pulls.detail')
        ),
        h(PlatformBadge, { platform: platform }),
        pull
          ? h(
              StateMark,
              { state: pull.state },
              t('pulls.' + (pull.state === 'open' ? 'open' : pull.state === 'closed' ? 'closed' : 'merged')) || pull.state
            )
          : null,
        pull && pull.isDraft ? h(Badge, null, t('pulls.draft')) : null
      ),
      h(ErrorBanner, { error: error }),
      notice ? h('div', { className: 'dtr-note' }, notice) : null,
      pull ? h('div', { className: 'dtr-detail-title' }, '#' + pull.number + ' ' + pull.title) : h(Empty, { loading: true }, t('loading')),
      pull
        ? h(
            'div',
            { className: 'dtr-kv' },
            pull.author ? h('span', null, pull.author.login) : null,
            h('span', { className: 'dtr-branch' }, h(Glyph, { name: 'branch', size: 13 }), pull.head.ref + ' → ' + pull.base.ref),
            pull.createdAt ? h('span', null, shortTime(pull.createdAt)) : null,
            pull.webUrl
              ? h(
                  'a',
                  { href: pull.webUrl, target: '_blank', rel: 'noreferrer', 'aria-label': 'GitHub / Gitee ↗' },
                  h(Glyph, { name: 'external', size: 14 })
                )
              : null
          )
        : null,
      pull && pull.body ? h('div', { className: 'dtr-prose' }, pull.body) : null,
      props.writeEnabled && pull && (canClose || canReopen || canReady)
        ? h(
            'div',
            { className: 'dtr-row-actions' },
            canReady
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'dtr-btn primary',
                    disabled: busy,
                    onClick: function () {
                      runAction('pull/ready', {}, t('pulls.ready') + ' #' + pull.number + '?')
                    }
                  },
                  t('pulls.ready')
                )
              : null,
            canClose
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'dtr-btn',
                    disabled: busy,
                    onClick: function () {
                      runAction('pull/close', { reopen: false }, t('pulls.close') + ' #' + pull.number + '?')
                    }
                  },
                  t('pulls.close')
                )
              : null,
            canReopen
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'dtr-btn',
                    disabled: busy,
                    onClick: function () {
                      runAction('pull/close', { reopen: true }, t('pulls.reopen') + ' #' + pull.number + '?')
                    }
                  },
                  t('pulls.reopen')
                )
              : null
          )
        : null,
      !props.writeEnabled && pull ? h('div', { className: 'dtr-note' }, t('write.disabled')) : null,
      hasCap(caps, 'pulls', 'readiness')
        ? h(
            'div',
            { className: 'dtr-readiness' },
            h(
              'h3',
              null,
              h(Glyph, { name: 'check', size: 14 }),
              ' ',
              t('pulls.readiness'),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dtr-btn',
                  style: { marginLeft: 'auto' },
                  onClick: function () {
                    if (selected !== null) openPull({ number: selected })
                  }
                },
                h(Glyph, { name: 'refresh', size: 12 }),
                t('pulls.readiness.refresh')
              )
            ),
            !readiness
              ? h(Empty, { loading: true }, t('loading'))
              : readiness.error
                ? h('div', { className: 'dtr-note' }, t('pulls.readiness.unavailable') + ': ' + String(readiness.error))
                : h(
                    'div',
                    null,
                    h(
                      'div',
                      { className: 'dtr-kv' },
                      h(
                        'span',
                        {
                          className:
                            'dtr-badge ' +
                            (readiness.ready
                              ? readiness.uncertain || (readiness.warnings && readiness.warnings.length)
                                ? 'muted'
                                : 'ok'
                              : 'bad')
                        },
                        readiness.ready
                          ? readiness.uncertain || (readiness.warnings && readiness.warnings.length)
                            ? t('pulls.readiness.readyWithUnknown')
                            : t('pulls.readiness.ready')
                          : t('pulls.readiness.notReady')
                      ),
                      h(
                        'span',
                        null,
                        t('pulls.readiness.mergeable') +
                          ': ' +
                          (readiness.mergeable === true
                            ? isEnglish()
                              ? 'yes'
                              : '可以'
                            : readiness.mergeable === false
                              ? t('pulls.readiness.mergeable.false')
                              : t('pulls.readiness.mergeable.null'))
                      ),
                      readiness.mergeableState ? h('span', null, 'mergeableState: ' + readiness.mergeableState) : null,
                      readiness.reviewDecision ? h('span', null, 'reviewDecision: ' + readiness.reviewDecision) : null,
                      readiness.reviews
                        ? h(
                            'span',
                            null,
                            'approve ' + readiness.reviews.approved + ' / changes_requested ' + readiness.reviews.changesRequested
                          )
                        : null,
                      readiness.unresolvedReviewComments
                        ? h('span', null, t('pulls.reviewComments.unresolved') + ': ' + readiness.unresolvedReviewComments)
                        : null
                    ),
                    readiness.blockers && readiness.blockers.length
                      ? h(
                          'div',
                          null,
                          h('div', { className: 'dtr-note' }, t('pulls.readiness.blockers')),
                          h(
                            'ul',
                            { className: 'dtr-readiness-list' },
                            readiness.blockers.map(function (b: any, i: any) {
                              return h(
                                'li',
                                { key: 'b-' + i },
                                t('pulls.readiness.blocker.' + b) === 'pulls.readiness.blocker.' + b ? b : t('pulls.readiness.blocker.' + b)
                              )
                            })
                          )
                        )
                      : null,
                    readiness.warnings && readiness.warnings.length
                      ? h(
                          'div',
                          null,
                          h('div', { className: 'dtr-note' }, t('pulls.readiness.warnings')),
                          h(
                            'ul',
                            { className: 'dtr-readiness-list' },
                            readiness.warnings.map(function (w: any, i: any) {
                              return h(
                                'li',
                                { key: 'w-' + i },
                                t('pulls.readiness.warning.' + w) === 'pulls.readiness.warning.' + w ? w : t('pulls.readiness.warning.' + w)
                              )
                            })
                          )
                        )
                      : null,
                    readiness.checks
                      ? h(
                          'div',
                          { className: 'dtr-note' },
                          'CI: ' +
                            readiness.checks.state +
                            ' · ' +
                            (readiness.checks.satisfied ? t('pulls.checks.satisfied') : t('pulls.checks.notSatisfied')) +
                            (readiness.checks.stale ? ' · ' + t('pulls.checks.stale') : '') +
                            (readiness.checks.requiredKnown === false ? ' · ' + t('pulls.readiness.warning.required-checks-unknown') : '')
                        )
                      : null,
                    h('div', { className: 'dtr-note' }, t('pulls.readiness.note'))
                  )
          )
        : null,
      hasCap(caps, 'pulls', 'checks')
        ? h(
            'div',
            { className: 'dtr-checks' },
            h(
              'h3',
              { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
              h(Glyph, { name: 'review', size: 14 }),
              ' ',
              t('pulls.checks'),
              checks && checks.state
                ? h(
                    'span',
                    { className: 'dtr-badge ' + (checks.state === 'success' ? 'ok' : checks.state === 'failure' ? 'bad' : 'muted') },
                    t('pulls.checks.state.' + checks.state) || checks.state
                  )
                : null,
              h(
                'button',
                {
                  type: 'button',
                  className: 'dtr-btn',
                  style: { marginLeft: 'auto' },
                  onClick: function () {
                    if (selected !== null) openPull({ number: selected })
                  }
                },
                h(Glyph, { name: 'refresh', size: 12 }),
                t('pulls.checks.refresh')
              )
            ),
            checks && checks.error ? h('div', { className: 'dtr-note' }, String(checks.error)) : null,
            !checks
              ? h(Empty, { loading: true }, t('loading'))
              : checks.checks.length === 0
                ? h(Empty, { icon: 'review' }, t('pulls.checks.none'))
                : h(
                    'ul',
                    { className: 'dtr-check-list' },
                    checks.checks.map(function (c: any, i: any) {
                      const tone =
                        c.status !== 'completed' || c.conclusion === 'pending'
                          ? 'pending'
                          : c.conclusion === 'success' || c.conclusion === 'neutral' || c.conclusion === 'skipped'
                            ? 'success'
                            : 'failure'
                      return h(
                        'li',
                        { key: (c.id || c.name || 'check') + '-' + i, className: 'dtr-check' },
                        h('span', { className: 'dtr-check-dot ' + tone }),
                        h('span', { className: 'dtr-check-name' }, c.name || t('pulls.checks')),
                        h('span', { className: 'dtr-check-state ' + tone }, c.conclusion || c.status || ''),
                        c.url ? h('a', { href: c.url, target: '_blank', rel: 'noreferrer' }, t('pulls.checks.open') + ' ↗') : null
                      )
                    })
                  ),
            checks && checks.stale ? h('div', { className: 'dtr-note' }, t('pulls.checks.stale')) : null,
            checks && checks.requiredKnown === false
              ? h(
                  'div',
                  { className: 'dtr-note' },
                  t('pulls.checks.requiredKnown') + ': ' + t('pulls.readiness.warning.required-checks-unknown')
                )
              : null,
            checks && checks.requiredKnown === true
              ? h(
                  'div',
                  { className: 'dtr-note' },
                  t('pulls.checks.requiredKnown') +
                    ': ' +
                    (checks.required && checks.required.length ? checks.required.join(', ') : '(none)') +
                    (checks.missing && checks.missing.length ? ' · ' + t('pulls.checks.missing') + ': ' + checks.missing.join(', ') : '')
                )
              : null,
            checks && checks.satisfied === false && checks.state === 'success' && checks.requiredKnown !== false
              ? h('div', { className: 'dtr-note' }, t('pulls.checks.notSatisfied'))
              : null,
            checks && checks.satisfied === true ? h('div', { className: 'dtr-note' }, t('pulls.checks.satisfied')) : null,
            checks && checks.sha
              ? h(
                  'div',
                  { className: 'dtr-note', style: { marginTop: '6px' } },
                  t('pulls.checks.sha') + ' ' + String(checks.sha).slice(0, 12)
                )
              : null
          )
        : null,
      hasCap(caps, 'pulls', 'reviews')
        ? h(
            'div',
            { className: 'dtr-reviews' },
            h('h3', null, h(Glyph, { name: 'review', size: 14 }), ' ', t('pulls.reviews')),
            !reviews
              ? null
              : reviews.error
                ? h('div', { className: 'dtr-note' }, String(reviews.error))
                : reviews.items.length === 0
                  ? h('p', { className: 'dtr-lzero' }, t('pulls.reviews.none'))
                  : h(
                      'ul',
                      { className: 'dtr-review-list' },
                      reviews.items.map(function (r: any) {
                        return h(
                          'li',
                          { key: r.id, className: 'dtr-review' },
                          h(
                            'span',
                            {
                              className:
                                'dtr-badge ' +
                                (r.state === 'APPROVED' || r.state === 'approved'
                                  ? 'ok'
                                  : r.state === 'CHANGES_REQUESTED' || r.state === 'changes_requested'
                                    ? 'bad'
                                    : 'muted')
                            },
                            r.state || '?'
                          ),
                          r.author ? h('span', { className: 'dtr-review-author' }, r.author.login) : null,
                          r.body ? h('span', { className: 'dtr-review-body' }, String(r.body).slice(0, 300)) : null,
                          r.submittedAt ? h('span', { className: 'dtr-commit-meta' }, shortTime(r.submittedAt)) : null
                        )
                      })
                    )
          )
        : null,
      h('h3', null, h(Glyph, { name: 'push', size: 14 }), ' ', t('pulls.diff')),
      h('h3', null, h(Glyph, { name: 'push', size: 14 }), ' ', t('pulls.diff')),
      diff && diff.error ? h('div', { className: 'dtr-error', role: 'alert' }, String(diff.error)) : null,
      diff && diff.truncated ? h('div', { className: 'dtr-note' }, t('pulls.diff.truncated')) : null,
      diff
        ? diff.patch
          ? h('pre', { className: 'dtr-pre' }, diff.patch)
          : diff.error
            ? null
            : h(Empty, { icon: 'pull' }, t('pulls.no.diff'))
        : h(Empty, { loading: true }, t('loading')),
      hasCap(caps, 'pulls', 'reviewComments')
        ? h(
            'div',
            { className: 'dtr-inline-reviews' },
            h('h3', null, h(Glyph, { name: 'comment', size: 14 }), ' ', t('pulls.reviewComments')),
            reviewComments && reviewComments.error ? h('div', { className: 'dtr-note' }, String(reviewComments.error)) : null,
            !reviewComments
              ? h(Empty, { loading: true }, t('loading'))
              : reviewComments.items.length === 0
                ? h(Empty, { icon: 'comment' }, t('pulls.reviewComments.none'))
                : h(
                    'ul',
                    { className: 'dtr-review-comments' },
                    reviewComments.items.map(function (rc: any) {
                      return h(
                        'li',
                        { key: rc.id, className: 'dtr-review-comment' },
                        h(
                          'div',
                          { className: 'dtr-kv' },
                          rc.author ? h('span', { style: { fontWeight: 600 } }, rc.author.login) : null,
                          rc.path ? h('span', { className: 'dtr-inline-path' }, rc.path + (rc.line ? ' : ' + rc.line : '')) : null,
                          rc.resolved === true
                            ? h('span', { className: 'dtr-badge ok' }, t('pulls.reviewComments.resolved'))
                            : rc.resolved === false
                              ? h('span', { className: 'dtr-badge muted' }, t('pulls.reviewComments.unresolved'))
                              : null,
                          rc.createdAt ? h('span', null, shortTime(rc.createdAt)) : null
                        ),
                        h('div', { className: 'dtr-comment-body' }, String(rc.body || '').slice(0, 2000))
                      )
                    })
                  ),
            props.writeEnabled && hasCap(caps, 'pulls', 'reviewComment')
              ? h(
                  'div',
                  { className: 'dtr-inline-form' },
                  h(
                    'div',
                    { className: 'dtr-note' },
                    reviewLocator(caps, platform) === 'position'
                      ? t('pulls.reviewComments.giteeHint')
                      : t('pulls.reviewComments.githubHint')
                  ),
                  h(
                    'div',
                    { className: 'dtr-row-actions' },
                    h('input', {
                      className: 'dtr-input',
                      placeholder: t('pulls.reviewComments.path.placeholder'),
                      value: inlinePath,
                      'aria-label': t('pulls.reviewComments.path'),
                      onChange: function (e: any) {
                        setInlinePath(fieldValue(e))
                      },
                      style: { flex: '2' }
                    }),
                    h('input', {
                      className: 'dtr-input',
                      type: 'number',
                      min: 1,
                      placeholder: t('pulls.reviewComments.line.placeholder'),
                      value: inlineLine,
                      'aria-label': t('pulls.reviewComments.line'),
                      onChange: function (e: any) {
                        setInlineLine(fieldValue(e))
                      },
                      style: { width: '130px' }
                    })
                  ),
                  h(
                    'div',
                    { className: 'dtr-field', style: { marginTop: '8px' } },
                    h('textarea', {
                      className: 'dtr-textarea',
                      placeholder: t('pulls.reviewComments.body'),
                      value: inlineBody,
                      onChange: function (e: any) {
                        setInlineBody(fieldValue(e))
                      }
                    })
                  ),
                  h(
                    'div',
                    { className: 'dtr-row-actions' },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'dtr-btn',
                        disabled: busy || !inlineBody.trim() || !inlinePath.trim() || !inlineLine,
                        onClick: submitInline
                      },
                      t('pulls.reviewComments.add')
                    )
                  )
                )
              : null
          )
        : null,
      h(Comments, { platform: platform, project: path, kind: 'pull', number: selected, caps: caps, count: null, reloadToken: reloadToken }),
      canComment
        ? h(
            'div',
            { className: 'dtr-comment-box' },
            h(
              'div',
              { className: 'dtr-field' },
              h('textarea', {
                className: 'dtr-textarea',
                placeholder: t('pulls.comment.placeholder'),
                value: comment,
                onChange: function (e: any) {
                  setComment(fieldValue(e))
                }
              })
            ),
            h(
              'div',
              { className: 'dtr-row-actions' },
              h(
                'button',
                { type: 'button', className: 'dtr-btn', disabled: busy || !comment.trim(), onClick: submitComment },
                t('pulls.comment')
              )
            )
          )
        : null,
      canReview
        ? h(
            'div',
            { className: 'dtr-action-panel' },
            h('h3', null, h(Glyph, { name: 'review', size: 14 }), ' ', t('pulls.review')),
            platform !== 'gitee'
              ? h(
                  'div',
                  { className: 'dtr-field' },
                  h('textarea', {
                    className: 'dtr-textarea',
                    placeholder: t('pulls.review.body'),
                    value: reviewBody,
                    onChange: function (e: any) {
                      setReviewBody(fieldValue(e))
                    }
                  })
                )
              : null,
            h(
              'div',
              { className: 'dtr-row-actions' },
              verdicts.map(function (v: any) {
                return h(
                  'button',
                  {
                    key: v[0],
                    type: 'button',
                    className: 'dtr-btn',
                    disabled: busy,
                    onClick: function () {
                      runAction(
                        'pull/review',
                        { verdict: v[0], body: platform === 'gitee' ? '' : reviewBody, force: v[0] === 'force' },
                        null
                      )
                    }
                  },
                  v[1]
                )
              })
            )
          )
        : null,
      canMerge
        ? h(
            'div',
            { className: 'dtr-action-panel dtr-merge-panel' },
            h('h3', null, h(Glyph, { name: 'merge', size: 14 }), ' ', t('pulls.merge')),
            h(
              'div',
              { className: 'dtr-row-actions' },
              h(
                'select',
                {
                  className: 'dtr-select',
                  style: { width: '150px' },
                  value: method,
                  onChange: function (e: any) {
                    setMethod(fieldValue(e))
                  },
                  'aria-label': t('pulls.merge.method')
                },
                ['merge', 'squash', 'rebase'].map(function (m: any) {
                  return h('option', { key: m, value: m }, m)
                })
              ),
              h(
                'label',
                { style: { display: 'inline-flex', gap: '6px', alignItems: 'center', fontSize: '12px' } },
                h('input', {
                  type: 'checkbox',
                  checked: deleteBranch,
                  onChange: function (e: any) {
                    setDeleteBranch(!!fieldChecked(e))
                  }
                }),
                t('pulls.delete.branch')
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'dtr-btn primary',
                  disabled: busy || headMissing,
                  onClick: function () {
                    runAction(
                      'pull/merge',
                      { method: method, expectedHeadSha: pull && pull.head ? pull.head.sha : '', deleteBranch: deleteBranch === true },
                      t('pulls.merge.confirm')
                    )
                  }
                },
                t('pulls.merge')
              )
            ),
            headMissing ? h('div', { className: 'dtr-note' }, t('pulls.no.sha')) : null
          )
        : null,
      pull && pull.state === 'open' && props.writeEnabled && !canMerge
        ? h('div', { className: 'dtr-note' }, t('pulls.only.open.merge'))
        : null,
      pull && pull.state === 'merged' ? h('div', { className: 'dtr-note' }, t('pulls.merged')) : null
    )
  }

  return h(
    'div',
    null,
    h(
      'div',
      { className: 'dtr-toolbar' },
      h(Segmented, {
        options: [
          { value: 'open', label: t('pulls.open'), active: state === 'open' },
          { value: 'closed', label: t('pulls.closed'), active: state === 'closed' },
          { value: 'all', label: t('pulls.all'), active: state === 'all' }
        ],
        onChange: function (v: any) {
          setState(v)
          setPage(1)
        }
      }),
      h('span', { className: 'grow' }),
      h('button', { type: 'button', className: 'dtr-btn', onClick: load, disabled: busy }, h(Glyph, { name: 'refresh' }), t('refresh')),
      props.writeEnabled && hasCap(caps, 'pulls', 'create')
        ? h(
            'button',
            {
              type: 'button',
              className: 'dtr-btn primary',
              onClick: function () {
                setCreateDraft(function (prev: any) {
                  return Object.assign({}, prev, { base: createDraft.base || project.defaultBranch || '' })
                })
                setShowForm(!showForm)
              }
            },
            h(Glyph, { name: 'plus' }),
            t('pulls.new')
          )
        : null
    ),
    h(ErrorBanner, { error: error }),
    showForm && props.writeEnabled
      ? h(
          'div',
          { className: 'dtr-form' },
          h(
            'div',
            { className: 'dtr-field' },
            h('label', null, t('pulls.title') + ' *'),
            h('input', {
              className: 'dtr-input',
              value: createDraft.title,
              onChange: function (e: any) {
                setCreateDraft(function (prev: any) {
                  return Object.assign({}, prev, { title: fieldValue(e) })
                })
              }
            })
          ),
          h(
            'div',
            { className: 'dtr-field' },
            h('label', null, t('pulls.head') + ' *'),
            h('input', {
              className: 'dtr-input',
              value: createDraft.head,
              onChange: function (e: any) {
                setCreateDraft(function (prev: any) {
                  return Object.assign({}, prev, { head: fieldValue(e) })
                })
              }
            })
          ),
          h(
            'div',
            { className: 'dtr-field' },
            h('label', null, t('pulls.base') + ' *'),
            h('input', {
              className: 'dtr-input',
              value: createDraft.base,
              onChange: function (e: any) {
                setCreateDraft(function (prev: any) {
                  return Object.assign({}, prev, { base: fieldValue(e) })
                })
              }
            })
          ),
          h(
            'div',
            { className: 'dtr-field' },
            h('label', null, t('pulls.body')),
            h('textarea', {
              className: 'dtr-textarea',
              value: createDraft.body,
              onChange: function (e: any) {
                setCreateDraft(function (prev: any) {
                  return Object.assign({}, prev, { body: fieldValue(e) })
                })
              }
            })
          ),
          h(
            'label',
            { style: { display: 'inline-flex', gap: '6px', alignItems: 'center', fontSize: '12px', marginBottom: '10px' } },
            h('input', {
              type: 'checkbox',
              checked: createDraft.draft === true,
              onChange: function (e: any) {
                setCreateDraft(function (prev: any) {
                  return Object.assign({}, prev, { draft: !!fieldChecked(e) })
                })
              }
            }),
            t('pulls.draft.option')
          ),
          h(
            'div',
            { className: 'dtr-row-actions' },
            h('button', { type: 'button', className: 'dtr-btn primary', disabled: busy, onClick: submitCreate }, t('pulls.create')),
            h(
              'button',
              {
                type: 'button',
                className: 'dtr-btn',
                onClick: function () {
                  setShowForm(false)
                }
              },
              t('cancel')
            )
          )
        )
      : null,
    list && list.items.length === 0 ? h(Empty, { icon: 'pull' }, t('pulls.empty')) : null,
    list
      ? h(
          'div',
          { className: 'dtr-list' },
          list.items.map(function (item: any) {
            return h(
              'button',
              {
                key: item.id,
                type: 'button',
                className: 'dtr-row',
                onClick: function () {
                  openPull(item)
                }
              },
              h('span', { className: 'num' }, '#' + item.number),
              h(
                'span',
                { style: { flex: '1 1 auto', minWidth: 0 } },
                h('div', { className: 'title' }, item.title, item.isDraft ? h(Badge, null, t('pulls.draft')) : null),
                h(
                  'div',
                  { className: 'meta' },
                  h(StateMark, { state: item.state }, stateLabel(item.state)),
                  h('span', { className: 'dtr-branch' }, h(Glyph, { name: 'branch', size: 12 }), item.head.ref + ' → ' + item.base.ref),
                  item.author ? h('span', { className: 'dtr-author' }, item.author.login) : null,
                  h('span', { className: 'dtr-time' }, shortTime(item.updatedAt))
                )
              )
            )
          })
        )
      : null,
    list
      ? h(Pager, {
          page: { number: page, nextPage: list.page && list.page.nextPage, total: list.page && list.page.total },
          onPage: setPage,
          busy: busy
        })
      : null
  )
}
