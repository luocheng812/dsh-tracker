/** Cross-repo read-only inbox (#26): "assigned to me", "review requested" and "my PR CI failing". Pure helpers shared by adapters, routes, tool and UI. */

/** Bucket keys in display order. Labels are translated by the caller. */
export const INBOX_BUCKETS = ['assigned', 'reviewRequested', 'ciFailing']

/** The GitHub Search queries behind each bucket. They are all read-only. */
export const INBOX_QUERIES = {
  assigned: 'is:issue is:open assignee:@me',
  reviewRequested: 'is:pr is:open review-requested:@me',
  ciFailing: 'is:pr is:open author:@me status:failure'
}

/** Normalise a GitHub Search issue/PR item into one inbox entry (pure). */
export function mapInboxItem(raw, { bucket, platform = 'github', host = 'github.com' } = {}) {
  const repository = String(raw?.repository_url ?? '').replace(/^.*\/repos\//, '')
  const labels = Array.isArray(raw?.labels)
    ? raw.labels
        .map((l) => (typeof l === 'string' ? l : l?.name))
        .filter(Boolean)
        .map(String)
    : []
  return {
    bucket: String(bucket ?? ''),
    kind: raw?.pull_request ? 'pr' : 'issue',
    platform,
    host,
    project: repository,
    number: Number(raw?.number),
    title: String(raw?.title ?? ''),
    state: raw?.state === 'closed' ? 'closed' : 'open',
    isDraft: Boolean(raw?.draft),
    author: raw?.user?.login ? { login: String(raw.user.login) } : null,
    url: String(raw?.html_url ?? ''),
    updatedAt: raw?.updated_at ? new Date(raw.updated_at).toISOString() : null,
    labels
  }
}

/** Group a flat list of items (each carrying a bucket) into ordered buckets + counts. */
export function groupInbox(items = []) {
  const buckets = { assigned: [], reviewRequested: [], ciFailing: [] }
  for (const item of Array.isArray(items) ? items : []) {
    if (item && buckets[item.bucket]) buckets[item.bucket].push(item)
  }
  const counts = { assigned: buckets.assigned.length, reviewRequested: buckets.reviewRequested.length, ciFailing: buckets.ciFailing.length }
  counts.total = counts.assigned + counts.reviewRequested + counts.ciFailing
  return { buckets, counts }
}

/**
 * Assemble the final inbox value from per-bucket items. A multi-platform caller passes
 * `items` directly (each already mapped with its bucket/platform); the legacy single-platform
 * form `{ platform, pages, errors }` is still accepted for tests.
 */
export function buildInbox({ platform = 'github', items = null, pages = {}, errors = [], generatedAt = new Date().toISOString() } = {}) {
  const all = []
  if (Array.isArray(items)) all.push(...items.filter(Boolean))
  else {
    for (const bucket of INBOX_BUCKETS) {
      const page = pages[bucket]
      for (const raw of Array.isArray(page) ? page : Array.isArray(page?.items) ? page.items : []) {
        all.push(raw && raw.bucket ? raw : mapInboxItem(raw, { bucket, platform }))
      }
    }
  }
  const grouped = groupInbox(all)
  return { platform, generatedAt, items: all, buckets: grouped.buckets, counts: grouped.counts, errors: Array.isArray(errors) ? errors : [] }
}

/** Render the inbox as compact Markdown for the tracker tool. */
export function renderInbox(value, platformLabel = '') {
  const lines = ['# 待我处理' + (platformLabel ? '（' + platformLabel + '）' : ''), '']
  const fresh = String(value?.generatedAt ?? '')
    .replace('T', ' ')
    .slice(0, 16)
  lines.push('生成于 ' + (fresh || '?') + ' · 指给我 ' + value.counts.assigned + ' · 请我评审 ' + value.counts.reviewRequested + ' · 我的 PR CI 失败 ' + value.counts.ciFailing)
  const titles = { assigned: '指给我', reviewRequested: '请我评审', ciFailing: '我的 PR CI 失败' }
  for (const bucket of INBOX_BUCKETS) {
    lines.push('', '## ' + titles[bucket] + ' (' + value.counts[bucket] + ')')
    const list = value.buckets[bucket]
    if (!list.length) {
      lines.push('(无)')
      continue
    }
    for (const item of list) {
      const label = item.kind === 'pr' ? '!' + item.number : '#' + item.number
      const draft = item.isDraft ? ' [draft]' : ''
      lines.push(
        '- ' + (item.platform ? item.platform + ':' : '') + (item.project || '?') + ' ' + label + ' [' + item.state + draft + '] ' + item.title + (item.url ? ' · ' + item.url : '')
      )
    }
  }
  if (value.errors?.length) {
    lines.push('', '## 部分失败')
    for (const error of value.errors) lines.push('- ' + error.bucket + ': ' + error.code + ' — ' + error.message)
  }
  return lines.join('\n')
}
