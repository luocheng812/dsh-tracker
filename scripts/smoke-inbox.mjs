import { execFileSync } from 'node:child_process'
import { createRoutes } from '../lib/routes.js'
const gh = 'C:/Program Files/GitHub CLI/gh.exe'
const token = execFileSync(gh, ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const { routes } = createRoutes({ ctx: { get: () => null }, config: { writeEnabled: false }, loadAccounts: async () => [{ platform: 'github', token }] })
const inbox = routes.find((r) => r.path.endsWith('/inbox'))
const res = await inbox.fetch(new Request('http://x/api/dsh-tracker/inbox?limit=10'))
const json = await res.json()
console.log('status:', res.status, 'ok:', json.ok)
if (json.ok) {
  console.log('counts:', JSON.stringify(json.value.counts))
  console.log('errors:', JSON.stringify(json.value.errors))
  for (const bucket of Object.keys(json.value.buckets)) {
    console.log('bucket', bucket, 'items:', json.value.buckets[bucket].length)
    for (const it of json.value.buckets[bucket].slice(0, 5)) console.log('  ', it.kind, it.platform + ':' + it.project, '#' + it.number, it.state, it.title.slice(0, 60))
  }
}
const bad = await inbox.fetch(new Request('http://x/api/dsh-tracker/inbox?limit=0'))
console.log('bad limit status:', bad.status, (await bad.json()).error?.code)
