#!/usr/bin/env node
// Real GitHub read-only smoke: exercises /status, project list, issues, milestones and PRs
// through the plugin's own route handlers with a token from the GitHub CLI keyring.
// Never writes upstream. Usage: node scripts/smoke-github-readonly.mjs
import { execFileSync } from 'node:child_process'
import { createRoutes } from '../src/host/routes/index.ts'

const gh = 'C:/Program Files/GitHub CLI/gh.exe'
const token = execFileSync(gh, ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const { routes } = createRoutes({
  ctx: { get: () => null },
  config: { writeEnabled: false },
  loadAccounts: async () => [{ platform: 'github', token }]
})
const call = async (name, query = '') => {
  const route = routes.find((r) => r.path.endsWith('/' + name))
  if (!route) throw new Error('missing route ' + name)
  const res = await route.fetch(new Request('http://x/api/dsh-tracker/' + name + (query ? '?' + query : '')))
  const body = await res.json()
  if (!res.ok || body.ok !== true) throw new Error(name + ' failed: ' + JSON.stringify(body.error ?? body).slice(0, 300))
  return body.value
}

const status = await call('status')
console.log(
  'status:',
  status.accounts.map((a) => `${a.platform}:${a.authenticated ? (a.login ?? 'ok') : 'unavailable'}`).join(', '),
  '| problems:',
  status.problems.length
)
const projects = await call('projects')
console.log('projects:', (projects.items ?? []).length, '| failures:', (projects.failures ?? []).length)
const target = (projects.items ?? []).find((p) => p.path === 'luocheng812/dsh-tracker') ?? (projects.items ?? [])[0]
if (!target) throw new Error('no visible repository to smoke')
const q = 'platform=' + encodeURIComponent(target.platform) + '&project=' + encodeURIComponent(target.path)
const issues = await call('issues', q + '&state=all')
console.log('issues:', (issues.items ?? issues).length)
const milestones = await call('milestones', q + '&state=all')
console.log('milestones:', (milestones.items ?? milestones).length)
const pulls = await call('pulls', q + '&state=all')
console.log('pulls:', (pulls.items ?? pulls).length)
console.log('GitHub read-only smoke OK')
