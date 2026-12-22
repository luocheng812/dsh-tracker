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
const proj = pjson.value.items.find((p) => p.path === 'luocheng812/quantra') || pjson.value.items[0]
if (proj) {
  const issueRes = await issues.fetch(new Request('http://x/api/dsh-project-hub/issues?platform=github&project=' + proj.path + '&state=all&limit=3'))
  const issueJson = await issueRes.json()
  console.log('quantra issues:', issueRes.status, issueJson.value.items.length, issueJson.value.items[0] ? '#' + issueJson.value.items[0].number : '')
  const n = issueJson.value.items[0]?.number
  if (n) {
    const comments = await (
      await routes
        .find((r) => r.path.endsWith('/issue/comments'))
        .fetch(new Request('http://x/api/dsh-project-hub/issue/comments?platform=github&project=' + proj.path + '&number=' + n + '&limit=3'))
    ).json()
    console.log('issue/comments via route:', comments.ok, comments.value.items.length)
  }
  const search = await (await issues.fetch(new Request('http://x/api/dsh-project-hub/issues?platform=github&project=' + proj.path + '&state=all&q=quantra&limit=3'))).json()
  console.log('issues?q=quantra via route:', search.ok, search.value.items.length, 'total', search.value.page.total)
  const pullList = await (
    await routes.find((r) => r.path.endsWith('/pulls')).fetch(new Request('http://x/api/dsh-project-hub/pulls?platform=github&project=' + proj.path + '&state=all&limit=3'))
  ).json()
  console.log('pulls via route:', pullList.ok, pullList.value.items.length)
  const pullNumber = pullList.value.items[0]?.number
  if (pullNumber) {
    const pc = await (
      await routes
        .find((r) => r.path.endsWith('/pull/comments'))
        .fetch(new Request('http://x/api/dsh-project-hub/pull/comments?platform=github&project=' + proj.path + '&number=' + pullNumber + '&limit=3'))
    ).json()
    console.log('pull/comments via route:', pc.ok, pc.value.items.length)
    const diff = await (
      await routes
        .find((r) => r.path.endsWith('/pull/diff'))
        .fetch(new Request('http://x/api/dsh-project-hub/pull/diff?platform=github&project=' + proj.path + '&number=' + pullNumber))
    ).json()
    console.log('pull/diff via route:', diff.ok, 'patch bytes', diff.value?.patch?.length ?? 0)
  }
}
