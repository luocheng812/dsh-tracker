/** Cross-repo read-only milestone progress summary (#33). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildMilestoneSummary,
  collectMilestoneSummary,
  isOverdue,
  milestonePercent,
  renderMilestoneSummary,
  sortSummary,
  summaryRow
} from '../../src/host/domain/milestone-summary.ts'
import { createRoutes } from '../../src/host/routes/index.ts'

test('milestonePercent: empty is 0, never 100; rounds the closed share', () => {
  assert.equal(milestonePercent(0, 0), 0)
  assert.equal(milestonePercent(1, 1), 50)
  assert.equal(milestonePercent(0, 5), 100)
  assert.equal(milestonePercent(2, 1), 33)
})

test('isOverdue only for open milestones with a past due date', () => {
  const now = Date.parse('2026-12-24T00:00:00Z')
  assert.equal(isOverdue({ state: 'open', dueOn: '2026-12-01T00:00:00Z' }, now), true)
  assert.equal(isOverdue({ state: 'closed', dueOn: '2026-12-01T00:00:00Z' }, now), false)
  assert.equal(isOverdue({ state: 'open', dueOn: '2027-01-01T00:00:00Z' }, now), false)
  assert.equal(isOverdue({ state: 'open', dueOn: null }, now), false)
})

test('summaryRow normalizes counts/percent/overdue and sortSummary orders overdue then open then due date', () => {
  const now = Date.parse('2026-12-24T00:00:00Z')
  const a = summaryRow(
    { number: 1, title: 'A', state: 'open', dueOn: '2026-12-01T00:00:00Z', openIssues: 2, closedIssues: 1 },
    { platform: 'github', project: 'o/r', now }
  )
  assert.equal(a.percent, 33)
  assert.equal(a.overdue, true)
  assert.equal(a.total, 3)
  const b = summaryRow(
    { number: 2, title: 'B', state: 'open', dueOn: '2026-12-30T00:00:00Z', openIssues: 1, closedIssues: 0 },
    { platform: 'github', project: 'o/r', now }
  )
  const c = summaryRow(
    { number: 3, title: 'C', state: 'closed', dueOn: null, openIssues: 0, closedIssues: 0 },
    { platform: 'github', project: 'o/r', now }
  )
  const rows = sortSummary([c, b, a])
  assert.deepEqual(
    rows.map((r) => r.number),
    [1, 2, 3]
  )
  const unknown = summaryRow(
    { number: 4, title: 'D', state: 'open', openIssues: null, closedIssues: null },
    { platform: 'github', project: 'o/r', now }
  )
  assert.equal(unknown.percent, null)
  assert.equal(unknown.total, null)
})

test('buildMilestoneSummary counts states and renders Markdown', () => {
  const rows = [
    summaryRow(
      { number: 1, title: 'Overdue one', state: 'open', dueOn: '2026-01-01T00:00:00Z', openIssues: 1, closedIssues: 1 },
      { platform: 'github', project: 'o/r', now: Date.parse('2026-12-24T00:00:00Z') }
    ),
    summaryRow(
      { number: 2, title: 'Closed one', state: 'closed', openIssues: 0, closedIssues: 3 },
      { platform: 'github', project: 'o/r', now: Date.parse('2026-12-24T00:00:00Z') }
    )
  ]
  const value = buildMilestoneSummary({ items: rows })
  assert.equal(value.counts.total, 2)
  assert.equal(value.counts.open, 1)
  assert.equal(value.counts.closed, 1)
  assert.equal(value.counts.overdue, 1)
  const text = renderMilestoneSummary(value)
  assert.match(text, /里程碑进度汇总/)
  assert.match(text, /github:o\/r #1 .*Overdue one/)
  assert.match(text, /已逾期/)
  const empty = renderMilestoneSummary(buildMilestoneSummary({ items: [] }))
  assert.match(empty, /没有匹配的里程碑/)
})

test('collectMilestoneSummary walks every project and reports failures per repo without hiding the rest', async () => {
  const adapters = [
    {
      platform: 'github',
      host: 'github.com',
      async listProjects() {
        return { items: [{ path: 'alice/demo' }, { path: 'alice/boom' }] }
      },
      async listMilestones(ref: any) {
        if (ref.path === 'alice/boom') throw Object.assign(new Error('boom'), { code: 'unavailable' })
        return [
          { number: 1, title: 'M1', state: 'open', dueOn: '2027-01-01T00:00:00Z', openIssues: 1, closedIssues: 1, webUrl: 'https://x/1' }
        ]
      }
    },
    {
      platform: 'gitee',
      host: 'gitee.com',
      async listProjects() {
        throw Object.assign(new Error('gitee down'), { code: 'unavailable' })
      }
    }
  ]
  const value = await collectMilestoneSummary({ adapters, now: Date.parse('2026-12-24T00:00:00Z') })
  assert.equal(value.items.length, 1)
  assert.equal(value.items[0].project, 'alice/demo')
  assert.equal(value.errors.length, 2)
  assert.ok(value.errors.some((e: any) => e.project === 'alice/boom' && e.code === 'unavailable'))
  assert.ok(value.errors.some((e: any) => e.platform === 'gitee'))
})

test('collectMilestoneSummary applies the state filter locally', async () => {
  const adapters = [
    {
      platform: 'github',
      async listProjects() {
        return { items: [{ path: 'alice/demo' }] }
      },
      async listMilestones() {
        return [
          { number: 1, title: 'open one', state: 'open', openIssues: 1, closedIssues: 0 },
          { number: 2, title: 'closed one', state: 'closed', openIssues: 0, closedIssues: 2 }
        ]
      }
    }
  ]
  const openOnly = await collectMilestoneSummary({ adapters, state: 'open' })
  assert.deepEqual(
    openOnly.items.map((i: any) => i.number),
    [1]
  )
  const closedOnly = await collectMilestoneSummary({ adapters, state: 'closed' })
  assert.deepEqual(
    closedOnly.items.map((i: any) => i.number),
    [2]
  )
})

test('GET /milestones/summary returns the cross-repo summary; invalid state is rejected before any request', async () => {
  const calls: string[] = []
  const fetchImpl = async (url: any) => {
    calls.push(String(url))
    const u = new URL(String(url))
    if (u.pathname === '/user/repos')
      return new Response(JSON.stringify([{ id: 1, full_name: 'alice/demo', html_url: 'https://github.com/alice/demo' }]), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    if (u.pathname === '/repos/alice/demo/milestones')
      return new Response(
        JSON.stringify([
          {
            number: 1,
            title: 'M1',
            state: 'open',
            due_on: '2027-01-01T00:00:00Z',
            open_issues: 2,
            closed_issues: 3,
            html_url: 'https://github.com/alice/demo/milestone/1'
          }
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } })
  }
  const { routes } = createRoutes({
    ctx: { get: () => null },
    config: {},
    loadAccounts: async () => [{ platform: 'github', token: 't' }],
    fetchImpl: fetchImpl as any
  })
  const route = routes.find((r) => r.path.endsWith('/milestones/summary'))
  assert.ok(route)
  const res = await route.fetch(new Request('http://x/api/dsh-tracker/milestones/summary?state=open'))
  const body = await res.json()
  assert.equal(res.status, 200)
  assert.equal(body.value.items.length, 1)
  assert.equal(body.value.items[0].percent, 60)
  assert.equal(body.value.counts.open, 1)
  assert.equal(body.value.items[0].overdue, false)
  assert.ok(calls.every((c) => !c.includes('POST')))
  const bad = await route.fetch(new Request('http://x/api/dsh-tracker/milestones/summary?state=bogus'))
  assert.equal(bad.status, 400)
})
