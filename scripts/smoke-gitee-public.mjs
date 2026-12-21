import { mapIssue, mapPull, mapMilestone } from '../lib/platforms/gitee.js'
const base = 'https://gitee.com/api/v5'
const repo = 'oschina/mcp-gitee'
async function get(path) {
  const r = await fetch(base + path)
  if (!r.ok) throw new Error(path + ' HTTP ' + r.status)
  return r.json()
}
try {
  const issues = await get(`/repos/${repo}/issues?per_page=3&state=all`)
  console.log('issues raw:', Array.isArray(issues) ? issues.length : typeof issues)
  if (Array.isArray(issues) && issues.length) {
    const m = mapIssue(issues[0], { owner: 'oschina', repo: 'mcp-gitee', host: 'gitee.com' })
    console.log(
      'mapped issue:',
      JSON.stringify({ number: m.number, title: m.title.slice(0, 30), state: m.state, author: m.author, milestone: m.milestone, labels: m.labels.length })
    )
  }
  const pulls = await get(`/repos/${repo}/pulls?per_page=3&state=all`)
  console.log('pulls raw:', Array.isArray(pulls) ? pulls.length : typeof pulls)
  if (Array.isArray(pulls) && pulls.length) {
    const m = mapPull(pulls[0], { owner: 'oschina', repo: 'mcp-gitee', host: 'gitee.com' })
    console.log('mapped pull:', JSON.stringify({ number: m.number, state: m.state, headRef: m.head.ref, baseRef: m.base.ref, author: m.author && m.author.login }))
  }
  const ms = await get(`/repos/${repo}/milestones?per_page=3&state=all`)
  console.log('milestones raw:', Array.isArray(ms) ? ms.length : typeof ms)
  if (Array.isArray(ms) && ms.length) {
    const m = mapMilestone(ms[0], { owner: 'oschina', repo: 'mcp-gitee', host: 'gitee.com' })
    console.log('mapped milestone:', JSON.stringify({ number: m.number, title: m.title, state: m.state }))
  }
} catch (e) {
  console.log('gitee guest smoke failed:', e.message)
}
