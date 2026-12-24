import { execFileSync } from 'node:child_process'
import { createRoutes } from '../lib/routes.js'

const gh = 'C:/Program Files/GitHub CLI/gh.exe'
const token = execFileSync(gh, ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const { routes } = createRoutes({ ctx: { get: () => null }, config: { writeEnabled: false }, loadAccounts: async () => [{ platform: 'github', token }] })
const route = routes.find((r) => r.path.endsWith('/digest'))
const res = await route.fetch(new Request('http://x/api/dsh-tracker/digest?days=7'))
const json = await res.json()
console.log('status:', res.status, 'ok:', json.ok)
if (json.ok) {
  const v = json.value
  console.log('window:', v.since, '→', v.until, 'days:', v.days)
  console.log('counts:', JSON.stringify(v.counts))
  console.log('errors:', JSON.stringify(v.errors))
  console.log('markdown chars:', v.markdown.length)
  console.log(v.markdown.split('\n').slice(0, 14).join('\n'))
  for (const key of Object.keys(v.sections)) {
    for (const it of v.sections[key].slice(0, 3)) console.log(' ', key, it.project, '#' + it.number, it.title.slice(0, 60))
  }
}
const bad = await route.fetch(new Request('http://x/api/dsh-tracker/digest?days=0'))
console.log('bad days:', bad.status)
