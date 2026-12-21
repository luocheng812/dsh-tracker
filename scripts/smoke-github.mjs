import { execFileSync } from 'node:child_process'
import { createGithubAdapter } from '../lib/platforms/github.js'
const gh = 'C:/Program Files/GitHub CLI/gh.exe'
let token = ''
try {
  token = execFileSync(gh, ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
} catch (e) {
  console.log('gh token unavailable:', String(e.stderr || e.message).slice(0, 120))
}
if (!token) process.exit(2)
const adapter = createGithubAdapter({ token })
const user = await adapter.verifyAuth()
console.log('auth:', user.login, '@', user.host)
const projects = await adapter.listProjects({ limit: 10 })
console.log(
  'projects:',
  projects.items.length,
  projects.items
    .slice(0, 5)
    .map((p) => p.path)
    .join(', ')
)
const target = projects.items.find((p) => p.path === 'luocheng812/dsh-vidglean') || projects.items[0]
if (!target) {
  console.log('no project')
  process.exit(0)
}
const ref = { platform: 'github', host: 'github.com', path: target.path, id: target.path }
const issues = await adapter.listIssues(ref, { state: 'all', limit: 5 })
console.log('issues:', issues.items.length, issues.items.map((i) => '#' + i.number + ' ' + i.title.slice(0, 30)).join(' | '))
const milestones = await adapter.listMilestones(ref, { state: 'all' })
console.log(
  'milestones:',
  milestones.length,
  milestones
    .slice(0, 3)
    .map((m) => m.title)
    .join(', ')
)
const pulls = await adapter.listPulls(ref, { state: 'all', limit: 5 })
console.log('pulls:', pulls.items.length, pulls.items.map((p) => '#' + p.number + ' ' + p.state).join(', '))
