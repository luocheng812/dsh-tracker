/**
 * Render the real generated client.js in jsdom against a mocked Host API, then
 * screenshot the resulting DOM with headless Chrome for visual review.
 *
 *   node scripts/preview-ui.mjs [shot ...]
 *
 * Shots are written to docs/screenshots/<name>.png; the intermediate HTML lives
 * under the OS temp directory so no preview files pollute the repo.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { mountClient, routeTable } from '../test/helpers/client-harness.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outDir = path.join(root, 'docs', 'screenshots')
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dph-preview-'))
const CHROME = process.env.DPH_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'

// Mirrors the real DSH design tokens (light + dark), so the preview is honest
// about contrast without touching any DSH profile.
const LIGHT_TOKENS = [
  '--dsw-alias-bg-base: #ffffff;',
  '--dsw-alias-bg-layer-1: #ffffff;',
  '--dsw-alias-bg-layer-2: #ffffff;',
  '--dsw-alias-bg-layer-3: #ffffff;',
  '--dsw-alias-bg-overlay: #e9ecf2;',
  '--dsw-alias-label-primary: #0f1115;',
  '--dsw-alias-label-secondary: #61666b;',
  '--dsw-alias-label-tertiary: #81858c;',
  '--dsw-alias-label-caption: #81858c;',
  '--dsw-alias-border-l1: rgba(0, 0, 0, 0.04);',
  '--dsw-alias-border-l2: rgba(0, 0, 0, 0.1);',
  '--dsw-alias-border-l3: rgba(0, 0, 0, 0.12);',
  '--dsw-alias-border-l4: rgba(0, 0, 0, 0.16);',
  '--dsw-alias-brand-primary: #0f1115;',
  '--dsw-alias-state-business-primary: #4176e6;',
  '--dsw-alias-state-success-primary: #22c55e;',
  '--dsw-alias-state-warn-primary: #f59e0b;',
  '--dsw-alias-state-error-primary: #ec1313;',
  '--dsw-alias-state-idle-primary: #adb2b8;',
  '--dsw-alias-interactive-bg-hover: rgba(38, 49, 72, 0.06);',
  '--dsw-alias-settings-card-fill: #ffffff;',
  '--dsw-alias-settings-card-stroke: rgba(0, 0, 0, 0.16);',
  '--dsw-alias-button-primary-fill: #0f1115;',
  '--dsw-alias-button-primary-hover: #43454a;',
  '--dsw-alias-label-primary-inverted: #ffffff;'
].join('\n')

const DARK_TOKENS = [
  '--dsw-alias-bg-base: #151517;',
  '--dsw-alias-bg-layer-1: #232324;',
  '--dsw-alias-bg-layer-2: #2c2c2e;',
  '--dsw-alias-bg-layer-3: #353638;',
  '--dsw-alias-bg-overlay: #43454a;',
  '--dsw-alias-label-primary: #f9fafb;',
  '--dsw-alias-label-secondary: #cfd3d6;',
  '--dsw-alias-label-tertiary: #adb2b8;',
  '--dsw-alias-label-caption: #adb2b8;',
  '--dsw-alias-border-l1: rgba(255, 255, 255, 0.06);',
  '--dsw-alias-border-l2: rgba(255, 255, 255, 0.12);',
  '--dsw-alias-border-l3: rgba(255, 255, 255, 0.16);',
  '--dsw-alias-border-l4: rgba(255, 255, 255, 0.2);',
  '--dsw-alias-brand-primary: #f9fafb;',
  '--dsw-alias-state-business-primary: #7aaaff;',
  '--dsw-alias-state-success-primary: #22c55e;',
  '--dsw-alias-state-warn-primary: #f59e0b;',
  '--dsw-alias-state-error-primary: #f25a5a;',
  '--dsw-alias-state-idle-primary: #cfd3d6;',
  '--dsw-alias-interactive-bg-hover: rgba(255, 255, 255, 0.08);',
  '--dsw-alias-settings-card-fill: #2c2c2e;',
  '--dsw-alias-settings-card-stroke: rgba(255, 255, 255, 0.2);',
  '--dsw-alias-button-primary-fill: #f9fafb;',
  '--dsw-alias-button-primary-hover: #ebeef2;',
  '--dsw-alias-label-primary-inverted: #353638;'
].join('\n')

const BASE_CSS = ['html, body, #root { height: 100%; }', 'body { margin: 0; background: var(--dsw-alias-bg-base); }', '#root { min-height: 100%; }'].join('\n')

function tokenCss(theme) {
  return ':root {\n' + LIGHT_TOKENS + '\n}\n' + (theme === 'dark' ? 'html[data-theme="dark"] {\n' + DARK_TOKENS + '\n}' : '') + '\n' + BASE_CSS
}

/* ---------- mock Host data ---------- */

const GH = { platform: 'github', host: 'github.com', id: 'gh:1', path: 'acme/hub', webUrl: 'https://github.com/acme/hub', defaultBranch: 'main', private: false }
const REPOS = [
  GH,
  { ...GH, id: 'gh:2', path: 'acme/design-tokens', webUrl: 'https://github.com/acme/design-tokens', defaultBranch: 'main' },
  { ...GH, id: 'gh:3', path: 'acme/relay', webUrl: 'https://github.com/acme/relay', private: true },
  { platform: 'gitee', host: 'gitee.com', id: 'ge:4', path: 'acme-lab/hub-mirror', webUrl: 'https://gitee.com/acme-lab/hub-mirror', defaultBranch: 'master', private: false }
]
const CAPS = {
  github: {
    issues: ['list', 'detail', 'create', 'update', 'comment', 'comments'],
    milestones: ['list', 'create', 'update', 'delete'],
    pulls: ['list', 'detail', 'diff', 'create', 'comment', 'comments', 'review', 'merge', 'close', 'reopen'],
    reviewVerdicts: ['approve', 'request_changes', 'comment']
  },
  gitee: {
    issues: ['list', 'detail', 'comments'],
    milestones: ['list'],
    pulls: ['list', 'detail', 'diff', 'comments']
  }
}

const ISSUES = [
  {
    id: 'i128',
    number: 128,
    title: '首页冷启动时偶发白屏，疑似缓存竞态',
    state: 'open',
    labels: [{ name: 'bug' }, { name: 'p1' }],
    milestone: { number: 1, title: 'v0.3.0' },
    author: { login: 'lin' },
    updatedAt: '2026-12-22T09:12:00Z',
    commentCount: 4
  },
  {
    id: 'i126',
    number: 126,
    title: '支持按标签筛选 Issue 列表',
    state: 'open',
    labels: [{ name: 'enhancement' }, { name: 'ux' }],
    milestone: { number: 1, title: 'v0.3.0' },
    author: { login: 'mira' },
    updatedAt: '2026-12-21T14:30:00Z',
    commentCount: 2
  },
  {
    id: 'i121',
    number: 121,
    title: 'Gitee 分页 total 为空时页码显示异常',
    state: 'open',
    labels: [{ name: 'bug' }],
    milestone: null,
    author: { login: 'chen' },
    updatedAt: '2026-12-20T08:05:00Z',
    commentCount: 1
  },
  {
    id: 'i118',
    number: 118,
    title: '补充中文 README 截图与快速开始',
    state: 'open',
    labels: [{ name: 'docs' }],
    milestone: null,
    author: { login: 'alice' },
    updatedAt: '2026-12-18T11:40:00Z',
    commentCount: 0
  },
  {
    id: 'i109',
    number: 109,
    title: '重构：把路由表拆分到独立模块',
    state: 'open',
    labels: [{ name: 'refactor' }],
    milestone: null,
    author: { login: 'bob' },
    updatedAt: '2026-12-15T06:20:00Z',
    commentCount: 3
  },
  {
    id: 'i102',
    number: 102,
    title: 'PR 合并后未刷新里程碑进度',
    state: 'open',
    labels: [{ name: 'bug' }, { name: 'milestone' }],
    milestone: { number: 1, title: 'v0.3.0' },
    author: { login: 'lin' },
    updatedAt: '2026-12-11T02:10:00Z',
    commentCount: 5
  }
]

const ISSUE_128 = {
  ...ISSUES[0],
  body: '## 现象\n\n在冷启动后 2 秒内快速切换到项目枢纽，列表会短暂闪白，随后才出现内容。\n\n## 复现步骤\n\n1. 清除浏览器缓存，重启 DSH\n2. 打开项目枢纽并连续切换两个仓库\n3. 观察列表区域约 300ms 的白屏\n\n## 期望\n\n保留上一帧内容，或至少显示骨架屏；切换仓库时不要卸载已加载的列表容器。',
  createdAt: '2026-12-18T03:22:00Z',
  webUrl: 'https://github.com/acme/hub/issues/128',
  assignees: [{ login: 'mira' }]
}

const COMMENTS_128 = [
  {
    id: 'c1',
    body: '我这边在 Windows + Chrome 150 上稳定复现。切换仓库时 useEffect 会先 setList(null)，列表组件整个被卸载了。',
    author: { login: 'mira' },
    createdAt: '2026-12-19T02:15:00Z',
    webUrl: 'https://github.com/acme/hub/issues/128#issuecomment-1',
    path: null
  },
  {
    id: 'c2',
    body: '倾向保留旧数据并在顶部叠加一条很轻的加载指示，比整块闪白柔和得多。可以顺便给列表加一个 min-height，避免布局抖动。',
    author: { login: 'chen' },
    createdAt: '2026-12-20T07:40:00Z',
    webUrl: '',
    path: 'src/03-page.js'
  },
  {
    id: 'c3',
    body: '收到，我在 #126 的筛选交互里一起处理：切换筛选条件时同样不要清空当前列表。',
    author: { login: 'lin' },
    createdAt: '2026-12-22T09:12:00Z',
    webUrl: '',
    path: null
  }
]

const MILESTONES = [
  {
    id: 'm1',
    number: 1,
    title: 'v0.3.0 · 界面重做',
    state: 'open',
    description: '统一信息层级，补全配置入口',
    dueOn: '2026-12-31T00:00:00Z',
    openIssues: 4,
    closedIssues: 3,
    webUrl: ''
  },
  {
    id: 'm2',
    number: 2,
    title: 'v0.2.2 · 安全收口',
    state: 'closed',
    description: '幂等键、审计日志与 allowHosts',
    dueOn: '2026-11-30T00:00:00Z',
    openIssues: 0,
    closedIssues: 6,
    webUrl: ''
  }
]

const PULLS = [
  {
    id: 'p87',
    number: 87,
    title: '重做项目枢纽主面板的信息层级',
    state: 'open',
    isDraft: false,
    head: { ref: 'feat/visual-refresh', sha: 'a1b2c3d' },
    base: { ref: 'main', sha: 'd4e5f6a' },
    author: { login: 'mira' },
    updatedAt: '2026-12-22T08:30:00Z'
  },
  {
    id: 'p84',
    number: 84,
    title: 'fix: 分页 total 为空时隐藏总数',
    state: 'open',
    isDraft: true,
    head: { ref: 'fix/pager-total', sha: 'b2c3d4e' },
    base: { ref: 'main', sha: 'd4e5f6a' },
    author: { login: 'chen' },
    updatedAt: '2026-12-21T05:10:00Z'
  },
  {
    id: 'p81',
    number: 81,
    title: 'chore: 补齐设置页权限提示',
    state: 'merged',
    isDraft: false,
    head: { ref: 'chore/settings-hints', sha: 'c3d4e5f' },
    base: { ref: 'main', sha: 'd4e5f6a' },
    author: { login: 'alice' },
    updatedAt: '2026-12-19T09:00:00Z'
  }
]

const PULL_87 = {
  ...PULLS[0],
  body: '把仓库列表收敛为 300px 的侧栏，主面板改成页签式布局；列表行加入编号胶囊、状态图标与标签。无接口改动。',
  createdAt: '2026-12-20T04:00:00Z',
  webUrl: 'https://github.com/acme/hub/pull/87'
}

function baseRoutes(writeEnabled) {
  return {
    status: {
      accounts: [
        { platform: 'github', host: 'github.com', authenticated: true, login: 'klaus' },
        { platform: 'gitee', host: 'gitee.com', authenticated: true, login: 'klaus-lab' }
      ],
      problems: [],
      policy: { writeEnabled, allowRepos: [] },
      capabilities: CAPS
    },
    projects: { items: REPOS, failures: [] },
    issues: (q) => ({ items: q.state === 'all' ? ISSUES : ISSUES, page: { nextPage: null, total: q.state === 'all' ? 9 : 6 } }),
    issue: (q) =>
      String(q.number) === '128'
        ? ISSUE_128
        : {
            ...(ISSUES.find((i) => String(i.number) === String(q.number)) || ISSUES[0]),
            body: 'Issue body',
            createdAt: '2026-12-18T03:22:00Z',
            webUrl: 'https://github.com/acme/hub/issues/' + q.number
          },
    'issue/comments': (q) => ({ items: String(q.number) === '128' ? COMMENTS_128 : [], page: { nextPage: null, total: null, number: Number(q.page) || 1 } }),
    milestones: { items: MILESTONES },
    pulls: (q) => ({
      items: q.state === 'closed' ? PULLS.filter((p) => p.state === 'closed') : q.state === 'all' ? PULLS : PULLS.filter((p) => p.state === 'open'),
      page: { nextPage: null, total: null }
    }),
    pull: (q) =>
      String(q.number) === '87'
        ? PULL_87
        : {
            ...PULLS[0],
            ...PULLS.find((p) => String(p.number) === String(q.number)),
            body: 'PR body',
            createdAt: '2026-12-20T04:00:00Z',
            webUrl: 'https://github.com/acme/hub/pull/' + q.number
          },
    'pull/diff': {
      baseSha: 'd4e5f6a',
      headSha: 'a1b2c3d',
      patch:
        'diff --git a/src/03-page.js b/src/03-page.js\n--- a/src/03-page.js\n+++ b/src/03-page.js\n@@ -1,3 +1,4 @@\n+<button class="dph-btn primary">新建 Issue</button>\n <div class="dph-toolbar">',
      truncated: false
    },
    'pull/comments': {
      items: [
        {
          id: 'pc1',
          body: '视觉上干净了很多，建议把里程碑进度条的圆角统一成 999px。',
          author: { login: 'chen' },
          createdAt: '2026-12-21T10:00:00Z',
          webUrl: '',
          path: 'src/02-css.js'
        }
      ],
      page: { nextPage: null, total: null }
    }
  }
}

/* ---------- capture helpers ---------- */

function snapshot(ui, theme) {
  const doc = ui.window.document
  doc.documentElement.setAttribute('data-theme', theme || 'light')
  if (!ui.container.querySelector('style')) throw new Error('the rendered client did not include its <style> block')
  const html = doc.documentElement.outerHTML
  const head =
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>dsh-project-hub · ' +
    (theme || 'light') +
    ' preview</title><style>\n' +
    tokenCss(theme || 'light') +
    '\n</style></head>'
  return html.replace('<head>', head)
}

function capture(name, html, width, height) {
  fs.mkdirSync(outDir, { recursive: true })
  const htmlPath = path.join(tmpDir, name + '.html')
  fs.writeFileSync(htmlPath, html, 'utf8')
  const pngPath = path.join(outDir, name + '.png')
  fs.rmSync(pngPath, { force: true })
  const profile = path.join(tmpDir, 'chrome-profile')
  execFileSync(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--allow-file-access-from-files',
      '--user-data-dir=' + profile,
      '--window-size=' + width + ',' + height,
      '--screenshot=' + pngPath,
      pathToFileURL(htmlPath).href
    ],
    { timeout: 120000, stdio: 'pipe' }
  )
  if (!fs.existsSync(pngPath)) throw new Error('Chrome did not write ' + pngPath)
  return pngPath
}

async function withUi(routes, run) {
  const ui = await mountClient({ lang: 'zh-CN' })
  ui.setHandler(routeTable(routes))
  try {
    await run(ui)
  } finally {
    await ui.unmount()
  }
}

async function openRepo(ui) {
  await ui.clickButton('刷新')
  await ui.flush()
  await ui.clickButton('acme/hub')
  await ui.flush()
}

/* ---------- states ---------- */

async function renderHome({ theme = 'light', writeEnabled = true } = {}) {
  let html = ''
  await withUi(baseRoutes(writeEnabled), async (ui) => {
    await openRepo(ui)
    html = snapshot(ui, theme)
  })
  return html
}

async function renderIssueDetail() {
  let html = ''
  await withUi(baseRoutes(true), async (ui) => {
    await openRepo(ui)
    await ui.clickButton('首页冷启动时偶发白屏')
    await ui.flush()
    html = snapshot(ui, 'light')
  })
  return html
}

async function renderNewIssue() {
  let html = ''
  await withUi(baseRoutes(true), async (ui) => {
    await openRepo(ui)
    await ui.clickButton('新建 Issue')
    const form = ui.container.querySelector('.dph-form')
    if (!form) throw new Error('new issue form did not render')
    const inputs = form.querySelectorAll('.dph-input')
    await ui.setValue(inputs[0], '为 Issue 列表增加键盘导航与快捷操作')
    await ui.setValue(
      form.querySelector('.dph-textarea'),
      '## 背景\n\n目前只能用鼠标逐条浏览 Issue，希望支持 ↑/↓ 选择、Enter 打开。\n\n## 验收\n\n- [ ] 方向键可在列表内移动焦点\n- [ ] Esc 返回列表时恢复原来的滚动位置'
    )
    await ui.setValue(inputs[1], 'enhancement, a11y')
    await ui.setValue(inputs[2], 'mira')
    await ui.setValue(inputs[3], '1')
    html = snapshot(ui, 'light')
  })
  return html
}

async function renderMilestones() {
  let html = ''
  await withUi(baseRoutes(true), async (ui) => {
    await openRepo(ui)
    await ui.clickButton('Milestone')
    await ui.flush()
    html = snapshot(ui, 'light')
  })
  return html
}

async function renderPullDetail() {
  let html = ''
  await withUi(baseRoutes(true), async (ui) => {
    await openRepo(ui)
    await ui.clickButton('Pull Request')
    await ui.flush()
    await ui.clickButton('重做项目枢纽主面板的信息层级')
    await ui.flush()
    html = snapshot(ui, 'light')
  })
  return html
}

async function renderSettings() {
  let html = ''
  const ui = await mountClient({ lang: 'zh-CN' })
  ui.setHandler(
    routeTable({
      'GET settings': {
        values: {
          writeEnabled: false,
          allowRepos: ['acme/hub'],
          dryRun: false,
          allowHosts: ['api.github.com'],
          github: { enabled: true, tokenRef: 'PROJECT_HUB_GITHUB_TOKEN', apiBase: '', ghCommand: '' },
          gitee: { enabled: true, tokenRef: 'PROJECT_HUB_GITEE_TOKEN', apiBase: '' }
        },
        tokens: {
          github: { tokenRef: 'PROJECT_HUB_GITHUB_TOKEN', configured: true, source: 'file', masked: 'ghp_••••bcd', writable: true, envName: 'GITHUB_TOKEN' },
          gitee: { tokenRef: 'PROJECT_HUB_GITEE_TOKEN', configured: false, source: null, masked: null, writable: true, envName: 'GITEE_TOKEN' }
        },
        writable: { config: true, tokens: true },
        defaults: { tokenRefs: {}, envNames: {}, apiBase: { github: 'https://api.github.com', gitee: 'https://gitee.com/api/v5' } },
        readonly: { stateDir: '' }
      }
    })
  )
  try {
    const Settings = ui.registrations['settings.section']
    if (!Settings) throw new Error('settings.section was not registered')
    await ui.render(Settings, { id: 'dsh-project-hub' })
    await ui.flush()
    html = snapshot(ui, 'light')
  } finally {
    await ui.unmount()
  }
  return html
}

async function renderSettingsDark() {
  let html = ''
  const ui = await mountClient({ lang: 'zh-CN' })
  ui.setHandler(
    routeTable({
      'GET settings': {
        values: {
          writeEnabled: true,
          allowRepos: ['acme/hub'],
          dryRun: false,
          allowHosts: ['api.github.com'],
          github: { enabled: true, tokenRef: 'PROJECT_HUB_GITHUB_TOKEN', apiBase: '', ghCommand: '' },
          gitee: { enabled: true, tokenRef: 'PROJECT_HUB_GITEE_TOKEN', apiBase: '' }
        },
        tokens: {
          github: { tokenRef: 'PROJECT_HUB_GITHUB_TOKEN', configured: true, source: 'file', masked: 'ghp_••••bcd', writable: true, envName: 'GITHUB_TOKEN' },
          gitee: { tokenRef: 'PROJECT_HUB_GITEE_TOKEN', configured: false, source: null, masked: null, writable: true, envName: 'GITEE_TOKEN' }
        },
        writable: { config: true, tokens: true },
        defaults: { tokenRefs: {}, envNames: {}, apiBase: { github: 'https://api.github.com', gitee: 'https://gitee.com/api/v5' } },
        readonly: { stateDir: '' }
      }
    })
  )
  try {
    const Settings = ui.registrations['settings.section']
    await ui.render(Settings, { id: 'dsh-project-hub' })
    await ui.flush()
    html = snapshot(ui, 'dark')
  } finally {
    await ui.unmount()
  }
  return html
}

/* ---------- entry ---------- */

const only = new Set(process.argv.slice(2))
const want = (name) => only.size === 0 || only.has(name)
const results = []
function emit(name, html, width, height) {
  if (!want(name)) return
  const png = capture(name, html, width, height)
  results.push({ name, png, width, height })
  process.stdout.write('captured ' + path.relative(root, png) + ' (' + width + '×' + height + ')\n')
}

if (want('home-light') || want('home-narrow') || want('home-dark')) {
  const light = await renderHome({ theme: 'light', writeEnabled: true })
  emit('home-light', light, 1440, 1100)
  emit('home-narrow', light, 760, 1240)
  const dark = await renderHome({ theme: 'dark', writeEnabled: false })
  emit('home-dark', dark, 1440, 1100)
}
if (want('issue-detail-light')) emit('issue-detail-light', await renderIssueDetail(), 1440, 1100)
if (want('new-issue-light')) emit('new-issue-light', await renderNewIssue(), 1440, 1320)
if (want('milestones-light')) emit('milestones-light', await renderMilestones(), 1440, 1100)
if (want('pull-detail-light')) emit('pull-detail-light', await renderPullDetail(), 1440, 1400)
if (want('settings-light')) emit('settings-light', await renderSettings(), 1440, 1200)
if (want('settings-dark')) emit('settings-dark', await renderSettingsDark(), 1440, 1200)

fs.rmSync(tmpDir, { recursive: true, force: true })
if (!results.length) {
  process.stderr.write('no shots matched: ' + [...only].join(', ') + '\n')
  process.exitCode = 1
}
