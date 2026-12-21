import { createRoutes } from '../lib/routes.js'
const { routes } = createRoutes({ ctx: { get: () => null }, config: { writeEnabled: false } })
const status = routes.find((r) => r.path.endsWith('/status'))
const json = await (await status.fetch(new Request('http://x/api/dsh-project-hub/status'))).json()
console.log(
  'status ok:',
  json.ok,
  '| accounts:',
  json.value.accounts.map((a) => a.platform + ':' + a.authenticated + ':' + (a.login || '')).join(', '),
  '| problems:',
  json.value.problems.length
)
const projects = routes.find((r) => r.path.endsWith('/projects'))
const p = await (await projects.fetch(new Request('http://x/api/dsh-project-hub/projects?limit=3'))).json()
console.log('projects ok:', p.ok, p.value.items.length, p.value.items.map((x) => x.platform + ':' + x.path).join(', '))
