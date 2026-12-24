/** Cross-repo read-only inbox (#26): "assigned to me", "review requested" and "my PR CI failing". Pure helpers shared by adapters, routes, tool and UI. */
import type { InboxItem, PlatformUser } from '../../shared/contracts.ts'

/** Bucket keys in display order. Labels are translated by the caller. */
export const INBOX_BUCKETS = ['assigned', 'reviewRequested', 'ciFailing'] as const

/** The GitHub Search queries behind each bucket. They are all read-only. */
export const INBOX_QUERIES = {
  assigned: 'is:issue is:open assignee:@me',
  reviewRequested: 'is:pr is:open review-requested:@me',
  ciFailing: 'is:pr is:open author:@me status:failure'
}

export interface InboxError {
  bucket: string
  code: string
  message: string
  platform?: string
}

/** Normalise a GitHub Search issue/PR item into one inbox entry (pure). */
export function mapInboxItem(
  raw: any,
  { bucket = '', platform = 'github', host = 'github.com' }: { bucket?: string; platform?: string; host?: string } = {}
): InboxItem {
  const repository = String(raw?.repository_url ?? '').replace(/^.*\/repos\//, '')
  const labels: string[] = Array.isArray(raw?.labels)
    ? raw.labels
        .map((l: any) => (typeof l === 'string' ? l : l?.name))
        .filter(Boolean)
        .map(String)
    : []
  const author: PlatformUser | null = raw?.user?.login ? { login: String(raw.user.login) } : null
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
    author,
    url: String(raw?.html_url ?? ''),
    updatedAt: raw?.updated_at ? new Date(raw.updated_at).toISOString() : null,
    labels
  }
}

export interface InboxCounts {
  assigned: number
  reviewRequested: number
  ciFailing: number
  total: number
}

/** Group a flat list of items (each carrying a bucket) into ordered buckets + counts. */
export function groupInbox(items: any[] = []) {
  const buckets: Record<'assigned' | 'reviewRequested' | 'ciFailing', InboxItem[]> = { assigned: [], reviewRequested: [], ciFailing: [] }
  for (const item of Array.isArray(items) ? items : []) {
    const bucket = item?.bucket as keyof typeof buckets
    if (bucket === 'assigned' || bucket === 'reviewRequested' || bucket === 'ciFailing') buckets[bucket].push(item)
  }
  const counts: InboxCounts = {
    assigned: buckets.assigned.length,
    reviewRequested: buckets.reviewRequested.length,
    ciFailing: buckets.ciFailing.length,
    total: 0
  }
  counts.total = counts.assigned + counts.reviewRequested + counts.ciFailing
  return { buckets, counts }
}

/**
 * Assemble the final inbox value from per-bucket items. A multi-platform caller passes
 * `items` directly (each already mapped with its bucket/platform); the legacy single-platform
 * form `{ platform, pages, errors }` is still accepted for tests.
 */
export function buildInbox({
  platform = 'github',
  items = null,
  pages = {},
  errors = [],
  generatedAt = new Date().toISOString()
}: any = {}) {
  const all: InboxItem[] = []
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
  return {
    platform,
    generatedAt,
    items: all,
    buckets: grouped.buckets,
    counts: grouped.counts,
    errors: Array.isArray(errors) ? errors : []
  }
}

/** Render the inbox as compact Markdown for the tracker tool. */
export function renderInbox(value: any, platformLabel = ''): string {
  const lines = ['# 待我处理' + (platformLabel ? '（' + platformLabel + '）' : ''), '']
  const fresh = String(value?.generatedAt ?? '')
    .replace('T', ' ')
    .slice(0, 16)
  lines.push(
    '生成于 ' +
      (fresh || '?') +
      ' · 指给我 ' +
      value.counts.assigned +
      ' · 请我评审 ' +
      value.counts.reviewRequested +
      ' · 我的 PR CI 失败 ' +
      value.counts.ciFailing
  )
  const titles: Record<string, string> = { assigned: '指给我', reviewRequested: '请我评审', ciFailing: '我的 PR CI 失败' }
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
        '- ' +
          (item.platform ? item.platform + ':' : '') +
          (item.project || '?') +
          ' ' +
          label +
          ' [' +
          item.state +
          draft +
          '] ' +
          item.title +
          (item.url ? ' · ' + item.url : '')
      )
    }
  }
  if (value.errors?.length) {
    lines.push('', '## 部分失败')
    for (const error of value.errors) lines.push('- ' + error.bucket + ': ' + error.code + ' — ' + error.message)
  }
  return lines.join('\n')
}
