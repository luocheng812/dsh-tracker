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
const target = projects.items.find((p) => p.path === 'luocheng812/quantra') || projects.items.find((p) => p.path === 'luocheng812/dsh-vidglean') || projects.items[0]
if (!target) {
  console.log('no project')
  process.exit(0)
}
const ref = { platform: 'github', host: 'github.com', path: target.path, id: target.path }
const issues = await adapter.listIssues(ref, { state: 'all', limit: 5 })
console.log('issues:', issues.items.length, issues.items.map((i) => '#' + i.number + ' ' + i.title.slice(0, 30)).join(' | '))
const search = await adapter.listIssues(ref, { state: 'all', q: 'quantra', limit: 5 })
console.log(
  'search(q=quantra):',
  search.items.length,
  'total',
  search.page.total,
  search.items
    .slice(0, 3)
    .map((i) => '#' + i.number)
    .join(', ')
)
const searchNone = await adapter.listIssues(ref, { state: 'all', q: 'zzzNoSuchTitleXyz', limit: 5 })
console.log('search(q=zzzNoSuchTitleXyz):', searchNone.items.length, 'total', searchNone.page.total)
const first = issues.items[0]
if (first) {
  const full = await adapter.getIssue(ref, first.number)
  console.log('issue detail:', '#' + full.number, 'labels', full.labels.length, 'comments', full.commentCount)
  const comments = await adapter.listIssueComments(ref, first.number, { limit: 5 })
  console.log('issue comments:', comments.items.length, comments.items[0] ? comments.items[0].author?.login + ': ' + comments.items[0].body.slice(0, 40).replace(/\n/g, ' ') : '')
}
const milestones = await adapter.listMilestones(ref, { state: 'all' })
console.log(
  'milestones:',
  milestones.length,
  milestones
    .slice(0, 3)
    .map((m) => m.title)
    .join(', ')
)
const pulls = await adapter.listPulls(ref, { state: 'all', limit: 20 })
console.log(
  'pulls:',
  pulls.items.length,
  pulls.items
    .slice(0, 6)
    .map((p) => '#' + p.number + ' ' + p.state)
    .join(', ')
)
const merged = pulls.items.find((p) => p.state === 'merged') || pulls.items[0]
if (merged) {
  const detail = await adapter.getPull(ref, merged.number)
  console.log('pull detail:', '#' + detail.number, detail.state, 'head', detail.head.ref, 'sha', detail.head.sha.slice(0, 8), 'base', detail.base.ref)
  const comments = await adapter.listPullComments(ref, merged.number, { limit: 5 })
  console.log('pull comments:', comments.items.length, comments.items[0] ? comments.items[0].author?.login + ': ' + comments.items[0].body.slice(0, 40).replace(/\n/g, ' ') : '')
  const diff = await adapter.getPullDiff(ref, merged.number)
  console.log('pull diff:', 'patch bytes', Buffer.byteLength(diff.patch), 'headSha', String(diff.headSha).slice(0, 8), 'has diff --git', diff.patch.includes('diff --git'))
}
console.log('write operations: not executed (real writes require explicit user confirmation)')
