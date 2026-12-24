import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRoutes } from '../lib/routes.js'

const gh = 'C:/Program Files/GitHub CLI/gh.exe'
const token = execFileSync(gh, ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-tracker-changes-smoke-'))
const { routes } = createRoutes({
  ctx: { get: () => null },
  config: { writeEnabled: false, stateDir },
  loadAccounts: async () => [{ platform: 'github', token }]
})
const get = (name) => routes.find((r) => r.path.endsWith('/' + name))
const changes = get('changes')
const mark = get('changes/mark')
const first = await (await changes.fetch(new Request('http://x/api/dsh-tracker/changes'))).json()
console.log('first run:', first.ok, 'firstRun=' + first.value.firstRun, 'items=' + first.value.items.length, 'errors=' + JSON.stringify(first.value.errors))
const m = await map(mark)
async function map(route) {
  const res = await route.fetch(
    new Request('http://x/api/dsh-tracker/changes/mark', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ platform: 'github' }) })
  )
  return res.json()
}
console.log('mark:', m.ok, m.value && m.value.lastSeenAt)
const after = await (await changes.fetch(new Request('http://x/api/dsh-tracker/changes'))).json()
console.log(
  'after:',
  after.ok,
  'firstRun=' + after.value.firstRun,
  'since=' + after.value.since,
  'items=' + after.value.items.length,
  'errors=' + JSON.stringify(after.value.errors)
)
console.log('state file exists:', fs.existsSync(path.join(stateDir, 'lastSeen.json')))
fs.rmSync(stateDir, { recursive: true, force: true })
