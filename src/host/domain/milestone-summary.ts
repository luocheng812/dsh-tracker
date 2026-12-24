/** Cross-repo read-only milestone progress summary (#33): pure helpers + collection. */
import type { PlatformAdapter, ProjectRef } from '../../shared/contracts.ts'

/** Percent complete for one milestone; an empty milestone is 0, never 100. */
export function milestonePercent(openIssues: unknown, closedIssues: unknown): number {
  const open = Number.isFinite(Number(openIssues)) ? Number(openIssues) : 0
  const closed = Number.isFinite(Number(closedIssues)) ? Number(closedIssues) : 0
  const total = open + closed
  if (total <= 0) return 0
  return Math.round((closed / total) * 100)
}

/** True when a milestone is still open and its due date is in the past. */
export function isOverdue(milestone: any, now: number = Date.now()): boolean {
  if (!milestone || milestone.state !== 'open' || !milestone.dueOn) return false
  const due = new Date(milestone.dueOn).getTime()
  return Number.isFinite(due) && due < now
}

export interface MilestoneSummaryRow {
  platform: string
  project: string
  number: number
  title: string
  state: 'open' | 'closed'
  dueOn: string | null
  openIssues: number | null
  closedIssues: number | null
  total: number | null
  percent: number | null
  overdue: boolean
  webUrl: string
}

/** Normalize one milestone (from any adapter) into a summary row. */
export function summaryRow(
  milestone: any,
  { platform, project, now = Date.now() }: { platform?: string; project?: string; now?: number } = {}
): MilestoneSummaryRow {
  const asCount = (value: unknown): number | null =>
    value === null || value === undefined || value === '' ? null : Number.isFinite(Number(value)) ? Number(value) : null
  const open = asCount(milestone.openIssues)
  const closed = asCount(milestone.closedIssues)
  const total = open === null && closed === null ? null : (open ?? 0) + (closed ?? 0)
  return {
    platform: platform || milestone.platform || '',
    project: project || milestone.projectId || '',
    number: Number(milestone.number),
    title: String(milestone.title ?? ''),
    state: milestone.state === 'closed' ? 'closed' : 'open',
    dueOn: milestone.dueOn ?? null,
    openIssues: open,
    closedIssues: closed,
    total,
    percent: total === null ? null : milestonePercent(open ?? 0, closed ?? 0),
    overdue: isOverdue(milestone, now),
    webUrl: String(milestone.webUrl ?? '')
  }
}

/**
 * Collect the milestone summary across every connected platform/repository. One broken
 * repository or platform is recorded in errors[] without hiding the rest. Read-only.
 */
export async function collectMilestoneSummary({
  adapters = [],
  problems = [],
  state = 'all',
  now = Date.now(),
  generatedAt = new Date().toISOString()
}: any = {}) {
  const items: MilestoneSummaryRow[] = []
  const errors: any[] = [...problems]
  for (const adapter of adapters as PlatformAdapter[]) {
    let projects: any[] = []
    try {
      const page = await adapter.listProjects({ limit: 100, page: 1 })
      projects = page.items ?? []
    } catch (error: any) {
      errors.push({
        platform: adapter.platform,
        code: String(error?.code ?? 'unavailable'),
        message: String(error?.message ?? error).slice(0, 300)
      })
      continue
    }
    for (const project of projects) {
      const parts = String(project.path ?? '').split('/')
      if (parts.length !== 2) continue
      try {
        const ref: ProjectRef = { platform: adapter.platform, host: adapter.host, path: project.path, id: project.id ?? project.path }
        const milestones = await adapter.listMilestones(ref, { state: 'all', page: 1, limit: 100 })
        for (const milestone of Array.isArray(milestones) ? milestones : []) {
          if (state === 'open' && milestone.state !== 'open') continue
          if (state === 'closed' && milestone.state !== 'closed') continue
          items.push(summaryRow(milestone, { platform: adapter.platform, project: project.path, now }))
        }
      } catch (error: any) {
        errors.push({
          platform: adapter.platform,
          project: project.path,
          code: String(error?.code ?? 'unavailable'),
          message: String(error?.message ?? error).slice(0, 300)
        })
      }
    }
  }
  return buildMilestoneSummary({ items, errors, state, generatedAt })
}

/** Sort: overdue first, then open before closed, then due date ascending. */
export function sortSummary(rows: any): MilestoneSummaryRow[] {
  return [...(Array.isArray(rows) ? rows : [])].sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1
    if (a.state !== b.state) return a.state === 'open' ? -1 : 1
    const da = a.dueOn ? new Date(a.dueOn).getTime() : Infinity
    const db = b.dueOn ? new Date(b.dueOn).getTime() : Infinity
    if (da !== db) return da - db
    return String(a.project).localeCompare(String(b.project)) || a.number - b.number
  })
}

/** Assemble the final value: rows + counts + errors. */
export function buildMilestoneSummary({ items = [], errors = [], state = 'all', generatedAt = new Date().toISOString() }: any = {}) {
  const rows = sortSummary(items)
  const counts = { open: 0, closed: 0, overdue: 0, total: rows.length }
  for (const row of rows) {
    if (row.state === 'open') counts.open++
    else counts.closed++
    if (row.overdue) counts.overdue++
  }
  return { generatedAt, state, items: rows, counts, errors: Array.isArray(errors) ? errors : [] }
}

/** Render the summary as compact Markdown for the tracker tool. */
export function renderMilestoneSummary(value: any): string {
  const lines = [
    '# 里程碑进度汇总',
    '',
    '共 ' + value.counts.total + ' 个 · 开启 ' + value.counts.open + ' · 已完成 ' + value.counts.closed + ' · 逾期 ' + value.counts.overdue
  ]
  if (!value.items.length) lines.push('', '(没有匹配的里程碑)')
  for (const row of value.items) {
    const pct = row.percent === null ? '?' : row.percent + '%'
    lines.push(
      '- ' +
        row.platform +
        ':' +
        row.project +
        ' #' +
        row.number +
        ' [' +
        row.state +
        '] ' +
        row.title +
        ' · ' +
        (row.closedIssues ?? '?') +
        '/' +
        (row.total ?? '?') +
        ' · ' +
        pct +
        (row.overdue ? ' · 已逾期' : '') +
        (row.dueOn ? ' · due ' + String(row.dueOn).slice(0, 10) : '') +
        (row.webUrl ? ' · ' + row.webUrl : '')
    )
  }
  if (value.errors && value.errors.length) {
    lines.push('', '## 部分失败')
    for (const e of value.errors)
      lines.push('- ' + (e.platform || '') + ' ' + (e.project || '') + ': ' + (e.code || 'error') + ' — ' + (e.message || ''))
  }
  return lines.join('\n')
}
