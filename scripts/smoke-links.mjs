import { execFileSync } from 'node:child_process'
import { createRoutes } from '../lib/routes.js'

const gh = 'C:/Program Files/GitHub CLI/gh.exe'
const token = execFileSync(gh, ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const dir = process.argv[2] || process.cwd()
const { routes } = createRoutes({
  ctx: { get: () => null },
  config: { writeEnabled: false, localRoots: [dir.replace(/\\[^\\]+$/, '')] },
  loadAccounts: async () => [{ platform: 'github', token }]
})
const route = routes.find((r) => r.path.endsWith('/local/links'))
const res = await route.fetch(new Request('http://x/api/dsh-tracker/local/links?dir=' + encodeURIComponent(dir)))
const json = await res.json()
console.log('status:', res.status, 'ok:', json.ok)
const v = json.value || {}
console.log('branch:', v.branch, '| platform:', v.platform, '| slug:', v.slug, '| supported:', v.supported)
console.log('pulls:', (v.pulls || []).map((p) => '#' + p.number + ' ' + p.state + ' ' + p.head + '→' + p.base).join('; ') || '(none)')
console.log('issues:', (v.issues || []).map((i) => '#' + i.number + ' ' + i.state + ' ' + i.title).join('; ') || '(none)')
console.log('candidates:', JSON.stringify(v.candidateIssueNumbers || []))
console.log('errors:', JSON.stringify(v.errors || []))
