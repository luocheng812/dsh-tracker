/** Weekly / standup digest (#34): pure time-window, mapping and Markdown helpers. */
import type { PlatformAdapter } from '../../shared/contracts.ts'

export const DIGEST_SECTIONS = ['merged', 'closedIssues', 'openedPullRequests', 'openedIssues'] as const

const SECTION_LABELS: Record<string, string> = {
  merged: '已合并 PR',
  closedIssues: '已关闭 issue',
  openedPullRequests: '新建 PR',
  openedIssues: '新建 issue'
}

/** The GitHub Search queries for one window (days back from now). */
export function digestQueries(sinceDate: string) {
  const day = String(sinceDate).slice(0, 10)
  return {
    merged: 'is:pr is:merged author:@me merged:>=' + day,
    closedIssues: 'is:issue is:closed assignee:@me closed:>=' + day,
    openedPullRequests: 'is:pr author:@me created:>=' + day,
    openedIssues: 'is:issue author:@me created:>=' + day
  }
}

/** Normalize one Search item into a digest row. */
export function mapDigestItem(raw: any, { section = '', platform = 'github' }: { section?: string; platform?: string } = {}) {
  const repository = String(raw?.repository_url ?? '').replace(/^.*\/repos\//, '')
  return {
    section: String(section ?? ''),
    kind: raw?.pull_request ? 'pr' : 'issue',
    platform,
    project: repository,
    number: Number(raw?.number),
    title: String(raw?.title ?? ''),
    state: raw?.state === 'closed' ? 'closed' : 'open',
    url: String(raw?.html_url ?? ''),
    updatedAt: raw?.updated_at ? new Date(raw.updated_at).toISOString() : null,
    closedAt: raw?.closed_at ? new Date(raw.closed_at).toISOString() : null
  }
}

/** YYYY-MM-DD of the window start (UTC), inclusive by date. */
export function windowStart(days: unknown, now: number = Date.now()): string {
  const n = Math.max(1, Math.min(30, Math.floor(Number(days) || 7)))
  return new Date(now - n * 86400000).toISOString().slice(0, 10)
}

/** Build the digest value from per-section item arrays. */
export function buildDigest({ days = 7, now = Date.now(), sections = {}, errors = [], generatedAt = new Date().toISOString() }: any = {}) {
  const out: Record<string, any[]> = {}
  const counts: Record<string, number> = { merged: 0, closedIssues: 0, openedPullRequests: 0, openedIssues: 0, total: 0 }
  for (const key of DIGEST_SECTIONS) {
    const list = Array.isArray(sections[key]) ? sections[key] : []
    out[key] = list
    counts[key] = list.length
    counts.total += list.length
  }
  const since = windowStart(days, now)
  const until = new Date(now).toISOString().slice(0, 10)
  const value: any = {
    days: Math.max(1, Math.min(30, Math.floor(Number(days) || 7))),
    since,
    until,
    generatedAt,
    sections: out,
    counts,
    errors: Array.isArray(errors) ? errors : []
  }
  value.markdown = renderDigestMarkdown(value)
  return value
}

/** Render the digest as a copy-pasteable Markdown standup summary. */
export function renderDigestMarkdown(value: any): string {
  const lines = ['# 周报 / 站会摘要（' + value.since + ' → ' + value.until + '，' + value.days + ' 天）', '']
  for (const key of DIGEST_SECTIONS) {
    lines.push('## ' + SECTION_LABELS[key] + ' (' + (value.counts[key] || 0) + ')')
    const list = value.sections?.[key] ?? []
    if (!list.length) lines.push('- （无）')
    for (const item of list) {
      const label = item.kind === 'pr' ? '!' + item.number : '#' + item.number
      lines.push(
        '- ' +
          (item.platform ? item.platform + ':' : '') +
          (item.project || '?') +
          ' ' +
          label +
          ' ' +
          item.title +
          (item.url ? ' · ' + item.url : '')
      )
    }
    lines.push('')
  }
  if (value.errors && value.errors.length) {
    lines.push('## 部分失败')
    for (const e of value.errors)
      lines.push('- ' + (e.platform || '') + ' ' + (e.section || '') + ': ' + (e.code || 'error') + ' — ' + (e.message || ''))
  }
  lines.push('共 ' + value.counts.total + ' 条')
  return lines.join('\n')
}

/** Render the digest as compact text for the tracker tool (same content as Markdown). */
export function renderDigest(value: any): string {
  return renderDigestMarkdown(value)
}

/**
 * Fetch the four Search queries for every connected adapter that implements `searchIssues`
 * (GitHub today); adapters without it are reported as unsupported instead of fabricated.
 */
export async function collectDigest({
  adapters = [],
  problems = [],
  days = 7,
  now = Date.now(),
  generatedAt = new Date().toISOString()
}: any = {}) {
  const n = Math.max(1, Math.min(30, Math.floor(Number(days) || 7)))
  const sections: Record<string, any[]> = { merged: [], closedIssues: [], openedPullRequests: [], openedIssues: [] }
  const errors: any[] = [...problems]
  const sinceDate = windowStart(n, now)
  const queries = digestQueries(sinceDate)
  for (const adapter of adapters as PlatformAdapter[]) {
    if (typeof adapter.searchIssues !== 'function') {
      errors.push({
        platform: adapter.platform,
        section: 'all',
        code: 'unsupported',
        message: adapter.platform + ' does not provide a cross-repo activity digest'
      })
      continue
    }
    for (const section of DIGEST_SECTIONS) {
      try {
        const raw = await adapter.searchIssues(queries[section], { limit: 50 })
        for (const item of raw?.items ?? []) sections[section].push(mapDigestItem(item, { section, platform: adapter.platform }))
      } catch (error: any) {
        errors.push({
          platform: adapter.platform,
          section,
          code: String(error?.code ?? 'unavailable'),
          message: String(error?.message ?? error).slice(0, 300)
        })
      }
    }
  }
  for (const key of DIGEST_SECTIONS) sections[key].sort((a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')))
  return buildDigest({ days: n, now, sections, errors, generatedAt })
}
