import { execFileSync } from 'node:child_process'
import { createRoutes } from '../lib/routes.js'

const gh = 'C:/Program Files/GitHub CLI/gh.exe'
const token = execFileSync(gh, ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const { routes } = createRoutes({ ctx: { get: () => null }, config: { writeEnabled: false }, loadAccounts: async () => [{ platform: 'github', token }] })
const route = routes.find((r) => r.path.endsWith('/milestones/summary'))
const res = await route.fetch(new Request('http://x/api/dsh-tracker/milestones/summary?state=all'))
const json = await res.json()
console.log('status:', res.status, 'ok:', json.ok)
if (json.ok) {
  console.log('counts:', JSON.stringify(json.value.counts))
  console.log('errors:', json.value.errors.length, JSON.stringify(json.value.errors.slice(0, 3)))
  for (const it of json.value.items.slice(0, 8))
    console.log(' ', it.platform, it.project, '#' + it.number, it.state, it.closedIssues + '/' + it.total, it.percent + '%', it.overdue ? 'OVERDUE' : '', it.title.slice(0, 50))
}
const open = await route.fetch(new Request('http://x/api/dsh-tracker/milestones/summary?state=open'))
console.log('open state counts:', JSON.stringify((await open.json()).value.counts))
const bad = await route.fetch(new Request('http://x/api/dsh-tracker/milestones/summary?state=bogus'))
console.log('bad state:', bad.status)
