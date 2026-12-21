import { execFileSync } from 'node:child_process'
import { createRoutes } from '../lib/routes.js'
const gh = 'C:/Program Files/GitHub CLI/gh.exe'
const token = execFileSync(gh, ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const { routes } = createRoutes({ ctx: { get: () => null }, config: { writeEnabled: false }, loadAccounts: async () => [{ platform: 'github', token }] })
for (const r of routes) console.log(r.methods.join(','), r.path)
const status = routes.find((r) => r.path.endsWith('/status'))
const res = await status.fetch(new Request('http://x/api/dsh-project-hub/status'))
const json = await res.json()
console.log('status:', JSON.stringify(json).slice(0, 300))
const projects = routes.find((r) => r.path.endsWith('/projects'))
const pjson = await (await projects.fetch(new Request('http://x/api/dsh-project-hub/projects?limit=5'))).json()
console.log(
  'projects ok:',
  pjson.ok,
  pjson.value.items.length,
  pjson.value.items
    .slice(0, 3)
    .map((p) => p.path)
    .join(', ')
)
const issues = routes.find((r) => r.path.endsWith('/issues'))
const ijson = await (await issues.fetch(new Request('http://x/api/dsh-project-hub/issues?platform=github&project=luocheng812/dsh-vidglean&state=all&limit=5'))).json()
console.log('issues ok:', ijson.ok, ijson.value.items.length)
const bad = await issues.fetch(new Request('http://x/api/dsh-project-hub/issues?platform=gitee&project=a/b'))
console.log('unconfigured gitee status:', bad.status, (await bad.json()).error.code)
