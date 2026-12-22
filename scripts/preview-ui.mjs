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

const LOCAL_SNAPSHOT = {
  at: '2026-12-22T17:10:13.562Z',
  roots: ['D:/Projects', 'D:/Projects/work', 'D:/Projects/dsh-plugins', 'D:/Obsidian'],
  source: 'config',
  counts: { total: 24, dirty: 4, ahead: 2, noUpstream: 4, noCommits: 1 },
  repos: [
    {
      name: 'obsidian-notes',
      dir: 'D:\\Obsidian\\obsidian-notes',
      branch: 'master',
      detached: false,
      hasCommits: true,
      upstream: 'origin/master',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: '992a34e', date: '2026-03-02', author: 'klausluo812', subject: 'refactor: 数据面板采用Dataview直接读取源文件' },
      remote: 'git@gitee.com:klausluo/obsidian-notes.git',
      slug: 'klausluo/obsidian-notes',
      platform: 'gitee'
    },
    {
      name: 'obsidian-quant',
      dir: 'D:\\Obsidian\\obsidian-quant',
      branch: 'master',
      detached: false,
      hasCommits: true,
      upstream: 'origin/master',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: '342cd74', date: '2026-03-13', author: 'klausluo', subject: 'docs(vault): normalize MOC frontmatter and expand RiskModels navigation' },
      remote: 'git@gitee.com:klausluo/obsidian-quant.git',
      slug: 'klausluo/obsidian-quant',
      platform: 'gitee'
    },
    {
      name: 'cad-ai',
      dir: 'D:\\Projects\\cad-ai',
      branch: '(no branch)',
      detached: false,
      hasCommits: false,
      upstream: '',
      ahead: 0,
      behind: 0,
      changed: [
        { code: '??', file: '.gitignore' },
        { code: '??', file: '.python-version' },
        { code: '??', file: 'README.md' },
        { code: '??', file: 'output/' },
        { code: '??', file: 'pyproject.toml' },
        { code: '??', file: 'src/' },
        { code: '??', file: 'uv.lock' },
        { code: '??', file: 'zhandian.py' }
      ],
      lastCommit: { sha: '', date: '', author: '', subject: '' },
      remote: '',
      slug: '',
      platform: ''
    },
    {
      name: 'cad-mcp',
      dir: 'D:\\Projects\\cad-mcp',
      branch: 'master',
      detached: false,
      hasCommits: true,
      upstream: '',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: '0f9311a', date: '2026-11-19', author: 'Administrator', subject: 'feat: cad_measure for closed polyline areas' },
      remote: '',
      slug: '',
      platform: ''
    },
    {
      name: 'dsh-panorama',
      dir: 'D:\\Projects\\dsh-plugins\\dsh-panorama',
      branch: 'main',
      detached: false,
      hasCommits: true,
      upstream: 'origin/main',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: '701d7b6', date: '2026-12-22', author: 'klausluo', subject: 'docs: remove stale 3.4.0 changelog placeholder' },
      remote: 'https://github.com/luocheng812/dsh-panorama.git',
      slug: 'luocheng812/dsh-panorama',
      platform: 'github'
    },
    {
      name: 'dsh-project-hub',
      dir: 'D:\\Projects\\dsh-plugins\\dsh-project-hub',
      branch: 'main',
      detached: false,
      hasCommits: true,
      upstream: 'origin/main',
      ahead: 1,
      behind: 0,
      changed: [],
      lastCommit: { sha: '2ae4ce3', date: '2026-12-23', author: 'klausluo', subject: 'feat: v0.3.0 — settings page, project_hub tool, rename to 项目看板, UI redesign' },
      remote: 'C:\\Users\\Administrator\\.dsh\\backup\\pre-project-hub-remove-2026-12-22T16-00-17\\dsh-project-hub.bundle',
      slug: '',
      platform: ''
    },
    {
      name: 'dsh-selfevolve',
      dir: 'D:\\Projects\\dsh-plugins\\dsh-selfevolve',
      branch: 'main',
      detached: false,
      hasCommits: true,
      upstream: 'origin/main',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: '502802f', date: '2026-12-22', author: 'klausluo', subject: 'chore: v0.1.1 — migrate to pnpm, add LICENSE, CI pnpm' },
      remote: 'https://github.com/luocheng812/dsh-selfevolve.git',
      slug: 'luocheng812/dsh-selfevolve',
      platform: 'github'
    },
    {
      name: 'dsh-vidglean',
      dir: 'D:\\Projects\\dsh-plugins\\dsh-vidglean',
      branch: 'main',
      detached: false,
      hasCommits: true,
      upstream: 'origin/main',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: '356c654', date: '2026-12-23', author: 'klausluo', subject: 'feat: Chrome one-click YouTube login, knowledge-home UX polish' },
      remote: 'https://github.com/luocheng812/dsh-vidglean.git',
      slug: 'luocheng812/dsh-vidglean',
      platform: 'github'
    },
    {
      name: 'rea',
      dir: 'D:\\Projects\\rea',
      branch: 'master',
      detached: false,
      hasCommits: true,
      upstream: '',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: '44e6000', date: '2026-11-17', author: 'Administrator', subject: 'docs: DSH gateway incompatibility with REA allOf tool schemas' },
      remote: '',
      slug: '',
      platform: ''
    },
    {
      name: 'datakit',
      dir: 'D:\\Projects\\work\\datakit',
      branch: 'main',
      detached: false,
      hasCommits: true,
      upstream: 'origin/main',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: '31969e4', date: '2026-11-17', author: 'klausluo', subject: 'fix(test): 补齐 test_universe_classes.py 缺失的 os import（集成校验发现 F821）' },
      remote: 'git@gitee.com:klausluo/datakit.git',
      slug: 'klausluo/datakit',
      platform: 'gitee'
    },
    {
      name: 'factorkit',
      dir: 'D:\\Projects\\work\\factorkit',
      branch: 'master',
      detached: false,
      hasCommits: true,
      upstream: 'origin/master',
      ahead: 0,
      behind: 0,
      changed: [
        { code: 'M', file: 'scripts/check_finq_mapping_proto.py' },
        { code: 'M', file: 'scripts/finq_proto_index.py' },
        { code: 'M', file: 'scripts/gen_finq_field_mapping.py' },
        { code: 'M', file: 'scripts/refresh_finq_proto_snapshot.py' }
      ],
      lastCommit: { sha: '2d716391', date: '2026-12-06', author: 'klausluo', subject: "Merge remote-tracking branch 'origin/master'" },
      remote: 'git@gitee.com:klausluo/factorkit.git',
      slug: 'klausluo/factorkit',
      platform: 'gitee'
    },
    {
      name: 'finq-arch-wiki',
      dir: 'D:\\Projects\\work\\finq-arch-wiki',
      branch: 'migration/ideal-structure',
      detached: false,
      hasCommits: true,
      upstream: 'origin/migration/ideal-structure',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: '1994c3a', date: '2026-12-08', author: 'klausluo', subject: 'fix(deploy): 运行时补 fontconfig，配置注释对齐 runbook' },
      remote: 'git@gitee.com:finq/finq-wiki-platform.git',
      slug: 'finq/finq-wiki-platform',
      platform: 'gitee'
    },
    {
      name: 'finq-data',
      dir: 'D:\\Projects\\work\\finq-data',
      branch: 'fix/review-2026-12',
      detached: false,
      hasCommits: true,
      upstream: '',
      ahead: 0,
      behind: 0,
      changed: [
        { code: 'M', file: 'docs/known_issues.md' },
        { code: 'M', file: 'docs/research/scheduled-ingest-compose-20261221.md' },
        { code: 'M', file: 'docs/structure/08-运维脚本清单.md' },
        { code: 'M', file: 'ops/README.md' },
        { code: '??', file: 'ops/services/monitor_server_watch.py' },
        { code: '??', file: 'tests/test_monitor_server_watch.py' }
      ],
      lastCommit: { sha: 'af1a4426', date: '2026-12-23', author: 'klausluo', subject: 'feat(ops): add finq-monitor /api/health probe, systemd timer and tests' },
      remote: 'git@gitee.com:joliexu/finq-data.git',
      slug: 'joliexu/finq-data',
      platform: 'gitee'
    },
    {
      name: 'finq-docs',
      dir: 'D:\\Projects\\work\\finq-docs',
      branch: 'master',
      detached: false,
      hasCommits: true,
      upstream: 'origin/master',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: {
        sha: '55a06a4',
        date: '2026-10-01',
        author: 'joliexu',
        subject: 'chore: 新增 pyproject.toml — 作为 finq-quant uv workspace 虚拟成员(不打包, spider 仅用标准库)'
      },
      remote: 'joliexu:/data/projects/finq-quant/finq-docs',
      slug: '',
      platform: ''
    },
    {
      name: 'finq-ingest',
      dir: 'D:\\Projects\\work\\finq-ingest',
      branch: 'master',
      detached: false,
      hasCommits: true,
      upstream: 'origin/master',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: '88e6b07', date: '2026-12-21', author: 'klausluo', subject: 'docs: 版本基线更新到 v0.12.10 · master@bd4189c' },
      remote: 'git@gitee.com:klausluo/finq-ingest.git',
      slug: 'klausluo/finq-ingest',
      platform: 'gitee'
    },
    {
      name: 'finq-lhb',
      dir: 'D:\\Projects\\work\\finq-lhb',
      branch: 'master',
      detached: false,
      hasCommits: true,
      upstream: 'origin/master',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: 'dbd9929', date: '2026-09-29', author: 'joliexu', subject: 'docs: 技术架构与前端网页结构文档' },
      remote: 'joliexu:/data/projects/finq-lhb',
      slug: '',
      platform: ''
    },
    {
      name: 'finq-monitor',
      dir: 'D:\\Projects\\work\\finq-monitor',
      branch: 'master',
      detached: false,
      hasCommits: true,
      upstream: 'origin/master',
      ahead: 0,
      behind: 0,
      changed: [{ code: '??', file: 'sdk/python/build/' }],
      lastCommit: { sha: 'af20480', date: '2026-11-17', author: 'joliexu', subject: 'docs: 更新 readme.md' },
      remote: 'git@gitee.com:joliexu/finq-monitor.git',
      slug: 'joliexu/finq-monitor',
      platform: 'gitee'
    },
    {
      name: 'finq-push',
      dir: 'D:\\Projects\\work\\finq-push',
      branch: 'main',
      detached: false,
      hasCommits: true,
      upstream: 'origin/main',
      ahead: 1,
      behind: 0,
      changed: [],
      lastCommit: { sha: 'c148c28', date: '2026-12-22', author: 'klausluo', subject: 'fix(template): keep reserved table context when payload has table field' },
      remote: 'git@gitee.com:joliexu/finq-push.git',
      slug: 'joliexu/finq-push',
      platform: 'gitee'
    },
    {
      name: 'finq-wiki-content',
      dir: 'D:\\Projects\\work\\finq-wiki-content',
      branch: 'master',
      detached: false,
      hasCommits: true,
      upstream: 'origin/master',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: '67a7dd2', date: '2026-12-08', author: 'migration', subject: 'docs(push): 回执页改名去掉顿号并同步引用' },
      remote: 'git@gitee.com:finq/finq-wiki-content.git',
      slug: 'finq/finq-wiki-content',
      platform: 'gitee'
    },
    {
      name: 'legacy',
      dir: 'D:\\Projects\\work\\legacy',
      branch: 'develop',
      detached: false,
      hasCommits: true,
      upstream: 'origin/develop',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: '0830d563', date: '2025-12-12', author: 'klausluo', subject: 'refactor: datapipe' },
      remote: 'git@gitee.com:quant_01/legacy.git',
      slug: 'quant_01/legacy',
      platform: 'gitee'
    },
    {
      name: 'mantis',
      dir: 'D:\\Projects\\work\\mantis',
      branch: 'develop',
      detached: false,
      hasCommits: true,
      upstream: 'origin/develop',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: 'a0525fa', date: '2026-03-05', author: 'klausluo', subject: 'fix: 整合引擎/券商/配置/数据层与 Claude 配置迁移' },
      remote: 'git@gitee.com:quant_01/mantis.git',
      slug: 'quant_01/mantis',
      platform: 'gitee'
    },
    {
      name: 'pycad',
      dir: 'D:\\Projects\\work\\pycad',
      branch: 'master',
      detached: false,
      hasCommits: true,
      upstream: 'origin/master',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: '7315101', date: '2025-07-12', author: 'klausluo', subject: 'add deeplab' },
      remote: 'git@gitee.com:klausluo/pycad.git',
      slug: 'klausluo/pycad',
      platform: 'gitee'
    },
    {
      name: 'quant-docs',
      dir: 'D:\\Projects\\work\\quant-docs',
      branch: 'main',
      detached: false,
      hasCommits: true,
      upstream: 'origin/main',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: '7435e78', date: '2026-11-14', author: 'klausluo', subject: 'chore: 配置 gitee 仓库链接与页面编辑入口' },
      remote: 'git@gitee.com:klausluo/quant-docs.git',
      slug: 'klausluo/quant-docs',
      platform: 'gitee'
    },
    {
      name: 'riskkit',
      dir: 'D:\\Projects\\work\\riskkit',
      branch: 'main',
      detached: false,
      hasCommits: true,
      upstream: 'origin/main',
      ahead: 0,
      behind: 0,
      changed: [],
      lastCommit: { sha: '13a9030', date: '2026-11-17', author: 'joliexu', subject: 'docs: 更新 README 与 CLAUDE.md' },
      remote: 'git@gitee.com:klausluo/riskkit.git',
      slug: 'klausluo/riskkit',
      platform: 'gitee'
    }
  ]
}
const LOCAL_DETAILS = {
  'D:\\Obsidian\\obsidian-notes': {
    name: 'obsidian-notes',
    dir: 'D:\\Obsidian\\obsidian-notes',
    branch: 'master',
    detached: false,
    hasCommits: true,
    upstream: 'origin/master',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '992a34e', date: '2026-03-02', author: 'klausluo812', subject: 'refactor: 数据面板采用Dataview直接读取源文件' },
    remote: 'git@gitee.com:klausluo/obsidian-notes.git',
    slug: 'klausluo/obsidian-notes',
    platform: 'gitee',
    commits: [
      { sha: '992a34e', date: '2026-03-02', author: 'klausluo812', subject: 'refactor: 数据面板采用Dataview直接读取源文件' },
      { sha: '2070766', date: '2026-03-01', author: 'klausluo812', subject: 'chore: 移除PyYAML依赖' },
      { sha: '6f2a817', date: '2026-03-01', author: 'klausluo812', subject: 'refactor: 移除月度markdown文件和macro_monthly.csv' },
      { sha: '6dce3db', date: '2026-03-01', author: 'klausluo812', subject: 'feat: 更新宏观数据系统' },
      { sha: '2844ccc', date: '2026-02-28', author: 'klausluo', subject: 'chore: 纳入 .obsidian 配置、插件与脚本' },
      { sha: '2e3b51a', date: '2026-02-28', author: 'klausluo', subject: 'macro: 宏观研究框架与数据更新' },
      { sha: 'fe6718f', date: '2026-02-28', author: 'klausluo812', subject: 'feat(macro): add data dir (CSV + generated notes), dashboard and script for Obsidian charts' },
      { sha: 'ff54c52', date: '2026-02-27', author: 'klausluo', subject: 'vault backup: 2026-02-27 22:10:00' }
    ],
    branches: [{ name: 'master', sha: '0000000', date: '2026-03-02' }],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Obsidian\\obsidian-quant': {
    name: 'obsidian-quant',
    dir: 'D:\\Obsidian\\obsidian-quant',
    branch: 'master',
    detached: false,
    hasCommits: true,
    upstream: 'origin/master',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '342cd74', date: '2026-03-13', author: 'klausluo', subject: 'docs(vault): normalize MOC frontmatter and expand RiskModels navigation' },
    remote: 'git@gitee.com:klausluo/obsidian-quant.git',
    slug: 'klausluo/obsidian-quant',
    platform: 'gitee',
    commits: [
      { sha: '342cd74', date: '2026-03-13', author: 'klausluo', subject: 'docs(vault): normalize MOC frontmatter and expand RiskModels navigation' },
      {
        sha: 'd48a459',
        date: '2026-03-11',
        author: 'klausluo',
        subject:
          'feat(books): add book notes, QEPM MOC, Alpha/Dashboard notes and chinese-market-mcp   - Books: add notes for Bayesian Methods in Finance, Beyond Greed and Fear,     Expected Returns, Factor Investing, ML for Asset Managers, Portfolio Construction,     QEPM, Risk Management (Hull), Statistical Learning with Sparsity, Thinking Fast and Slow   - 05-Books-MOC: add QEPM entry and Dataview section, normalize frontmatter   - Alpha/Strategies: 因子知识库-综合梳理   - Dashboard: 行为金融学笔记统计   - BehavioralFinance: new/expanded content   - tools/mcp: add chinese-market-mcp   - Remove obsidian.patch; .obsidian/workspace.json state cleanup'
      },
      {
        sha: 'e4b029e',
        date: '2026-03-10',
        author: 'klausluo',
        subject:
          '  feat(research): 扩展基金/个股/行业模块并引入 ER 图与审计体系   Research 结构调整与内容扩充:   - 新增 06-Fund-MOC 与 Research/Fund 基金研究导航与操作入口   - 个股: 代码统一为 6 位 A 股/5 位港股, 航发动力 600346→600893; 新增 30+ 只个股笔记   - 行业: 医药/周期/消费/科技/金融地产子目录, 补充交通运输/建筑工程/电子等笔记   - 新增 Research 全局 ER 图、宏观/行业/市场/估值等模块 ER 图及逻辑审查、审计报告   - 新增 _数据时效性管理规范.md、_术语统一标准.md   Books:   - 新增 BayesianMethodsInFinance, ExpectedReturns, FactorInvesting,     MLForAssetManagers, PortfolioConstructionAndRiskBudgeting,     RiskManagementAndFinancialInstitutions, StatisticalLearningWithSparsity   其他:   - 移除 .mcp.json、Research/SOP/TODO_SOP体系建设清单.md   - 更新 00-Research-MOC/Investment/Markets/Valuation 等 MOC 与 SOP   - .gitignore 与 workspace 等配置更新'
      },
      { sha: 'e654c6f', date: '2026-03-09', author: 'klausluo', subject: 'docs(research): 新增 SOP 模块 + 完成 A股政策跟踪体系' },
      { sha: '498fd95', date: '2026-03-09', author: 'klausluo', subject: 'docs(research): 新增 Markets 和 Company 两大研究模块' },
      { sha: '538b691', date: '2026-03-06', author: 'klausluo', subject: '  chore(vault): 系统修复与配置同步' },
      { sha: '3c97dd5', date: '2026-03-05', author: 'klausluo', subject: 'docs(macro): 更新中国宏观研究体系，补充2025年全年数据' },
      { sha: 'dd1599b', date: '2026-03-02', author: 'klausluo', subject: 'chore: vault updates - MOC, Research, Books, Data, Models, Alpha' }
    ],
    branches: [{ name: 'master', sha: '0000000', date: '2026-03-13' }],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\cad-ai': {
    name: 'cad-ai',
    dir: 'D:\\Projects\\cad-ai',
    branch: '(no branch)',
    detached: false,
    hasCommits: false,
    upstream: '',
    ahead: 0,
    behind: 0,
    changed: [
      { code: '??', file: '.gitignore' },
      { code: '??', file: '.python-version' },
      { code: '??', file: 'README.md' },
      { code: '??', file: 'output/' },
      { code: '??', file: 'pyproject.toml' },
      { code: '??', file: 'src/' },
      { code: '??', file: 'uv.lock' },
      { code: '??', file: 'zhandian.py' }
    ],
    lastCommit: { sha: '', date: '', author: '', subject: '' },
    remote: '',
    slug: '',
    platform: '',
    commits: [],
    branches: [],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\cad-mcp': {
    name: 'cad-mcp',
    dir: 'D:\\Projects\\cad-mcp',
    branch: 'master',
    detached: false,
    hasCommits: true,
    upstream: '',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '0f9311a', date: '2026-11-19', author: 'Administrator', subject: 'feat: cad_measure for closed polyline areas' },
    remote: '',
    slug: '',
    platform: '',
    commits: [
      { sha: '0f9311a', date: '2026-11-19', author: 'Administrator', subject: 'feat: cad_measure for closed polyline areas' },
      { sha: '9083e8b', date: '2026-11-17', author: 'Administrator', subject: 'feat: robust no-document status; external MCP client demos' },
      { sha: '1794cc0', date: '2026-11-17', author: 'Administrator', subject: 'feat: cad_open/cad_close to open arbitrary DWG by path' },
      { sha: '99beed8', date: '2026-11-17', author: 'Administrator', subject: 'docs: capability assessment for reading CAD/DWG' },
      { sha: 'c327b6a', date: '2026-11-17', author: 'Administrator', subject: 'docs: standalone MCP usage, client config example, runner' },
      { sha: 'edc4750', date: '2026-11-17', author: 'Administrator', subject: 'feat: AutoCAD 2008 MCP server via COM' }
    ],
    branches: [{ name: 'master', sha: '0000000', date: '2026-11-19' }],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\dsh-plugins\\dsh-panorama': {
    name: 'dsh-panorama',
    dir: 'D:\\Projects\\dsh-plugins\\dsh-panorama',
    branch: 'main',
    detached: false,
    hasCommits: true,
    upstream: 'origin/main',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '701d7b6', date: '2026-12-22', author: 'klausluo', subject: 'docs: remove stale 3.4.0 changelog placeholder' },
    remote: 'https://github.com/luocheng812/dsh-panorama.git',
    slug: 'luocheng812/dsh-panorama',
    platform: 'github',
    commits: [
      { sha: '701d7b6', date: '2026-12-22', author: 'klausluo', subject: 'docs: remove stale 3.4.0 changelog placeholder' },
      {
        sha: '7704ccc',
        date: '2026-12-22',
        author: 'klausluo',
        subject: 'feat: v3.4.0 — P2 governance domains (plan/permissions/team/workflow/terminals/telemetry/credentials), L2 governance card, coverage gate'
      },
      { sha: 'b6aa10a', date: '2026-12-22', author: 'klausluo', subject: 'docs: mention settings.section seats in system page slot note' },
      { sha: 'a82a200', date: '2026-12-22', author: 'klausluo', subject: 'feat: v3.3.0 — deliverables inspector, settings section, wider typecheck, doc drift fixes' },
      { sha: '435d759', date: '2026-12-22', author: 'klausluo', subject: 'v3.2.1: fix session-panel slim deep link via in-memory view request' },
      {
        sha: '667e3d4',
        date: '2026-12-22',
        author: 'klausluo',
        subject: 'v3.2.0: Phase 3 new views — system page, L2 todo/goal/boundary inspectors, session-panel slim, schema v2'
      },
      { sha: '228d320', date: '2026-12-22', author: 'klausluo', subject: 'v3.1.0: Phase 2 L1 redesign (6 blocks) + L2 session workspace drill-down' },
      { sha: '2e4d609', date: '2026-12-22', author: 'klausluo', subject: 'v3.0.0: rename to dsh-panorama, unify identity, pnpm+typecheck baseline' }
    ],
    branches: [{ name: 'main', sha: '0000000', date: '2026-12-22' }],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\dsh-plugins\\dsh-project-hub': {
    name: 'dsh-project-hub',
    dir: 'D:\\Projects\\dsh-plugins\\dsh-project-hub',
    branch: 'main',
    detached: false,
    hasCommits: true,
    upstream: 'origin/main',
    ahead: 1,
    behind: 0,
    changed: [],
    lastCommit: { sha: '2ae4ce3', date: '2026-12-23', author: 'klausluo', subject: 'feat: v0.3.0 — settings page, project_hub tool, rename to 项目看板, UI redesign' },
    remote: 'C:\\Users\\Administrator\\.dsh\\backup\\pre-project-hub-remove-2026-12-22T16-00-17\\dsh-project-hub.bundle',
    slug: '',
    platform: '',
    commits: [
      { sha: '2ae4ce3', date: '2026-12-23', author: 'klausluo', subject: 'feat: v0.3.0 — settings page, project_hub tool, rename to 项目看板, UI redesign' },
      { sha: '242bd52', date: '2026-12-22', author: 'klausluo', subject: 'fix: localize issue/PR state labels in list rows' },
      { sha: '964cece', date: '2026-12-22', author: 'klausluo', subject: 'feat: v0.2.2 — dryRun, audit log, idempotency keys, allowHosts, project paging' },
      { sha: '80bf434', date: '2026-12-22', author: 'klausluo', subject: 'chore: v0.2.1 — migrate to pnpm, add CI workflow' },
      { sha: 'a6d1233', date: '2026-12-22', author: 'klausluo', subject: 'fix: validate pull/create title, head and base before upstream' },
      { sha: '280dfd6', date: '2026-12-22', author: 'klausluo', subject: 'docs: update test count in changelog' },
      { sha: 'efa9ed8', date: '2026-12-22', author: 'klausluo', subject: 'docs: clarify Gitee merge SHA check is read-time only' },
      { sha: 'fc734cf', date: '2026-12-22', author: 'klausluo', subject: 'fix: restrict state filters to open|closed|all' }
    ],
    branches: [{ name: 'main', sha: '0000000', date: '2026-12-23' }],
    numstat: [],
    unpushed: [{ sha: '2ae4ce3', date: '2026-12-23', author: 'klausluo', subject: 'feat: v0.3.0 — settings page, project_hub tool, rename to 项目看板, UI redesign' }],
    stash: 0
  },
  'D:\\Projects\\dsh-plugins\\dsh-selfevolve': {
    name: 'dsh-selfevolve',
    dir: 'D:\\Projects\\dsh-plugins\\dsh-selfevolve',
    branch: 'main',
    detached: false,
    hasCommits: true,
    upstream: 'origin/main',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '502802f', date: '2026-12-22', author: 'klausluo', subject: 'chore: v0.1.1 — migrate to pnpm, add LICENSE, CI pnpm' },
    remote: 'https://github.com/luocheng812/dsh-selfevolve.git',
    slug: 'luocheng812/dsh-selfevolve',
    platform: 'github',
    commits: [
      { sha: '502802f', date: '2026-12-22', author: 'klausluo', subject: 'chore: v0.1.1 — migrate to pnpm, add LICENSE, CI pnpm' },
      { sha: '7aef34e', date: '2026-12-21', author: 'klausluo', subject: 'docs: fix test count in changelog' },
      { sha: 'b6fa1f5', date: '2026-12-21', author: 'klausluo', subject: 'feat(memory): feed settled outcomes back into the next report and proposal (0.1.0)' },
      { sha: 'a878883', date: '2026-12-21', author: 'klausluo', subject: 'docs: fix stale gate/restart wording in README and CHANGELOG' },
      {
        sha: '47e9301',
        date: '2026-12-21',
        author: 'klausluo',
        subject: 'feat: dsh-selfevolve 0.1.0 - SelfEvolve plugin (profile portrait, config checkups, guarded write loop, ledger)'
      }
    ],
    branches: [
      { name: 'history/pre-public', sha: '0000000', date: '2026-12-22' },
      { name: 'main', sha: '0000000', date: '2026-12-22' }
    ],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\dsh-plugins\\dsh-vidglean': {
    name: 'dsh-vidglean',
    dir: 'D:\\Projects\\dsh-plugins\\dsh-vidglean',
    branch: 'main',
    detached: false,
    hasCommits: true,
    upstream: 'origin/main',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '356c654', date: '2026-12-23', author: 'klausluo', subject: 'feat: Chrome one-click YouTube login, knowledge-home UX polish' },
    remote: 'https://github.com/luocheng812/dsh-vidglean.git',
    slug: 'luocheng812/dsh-vidglean',
    platform: 'github',
    commits: [
      { sha: '356c654', date: '2026-12-23', author: 'klausluo', subject: 'feat: Chrome one-click YouTube login, knowledge-home UX polish' },
      { sha: '49997fd', date: '2026-12-22', author: 'klausluo', subject: 'feat: UX feedback — knowledge home, in-page player, YouTube browser cookies' },
      { sha: '0da605c', date: '2026-12-22', author: 'klausluo', subject: 'docs: refresh slot count, bundle size and version-history wording' },
      { sha: 'c3ce7b6', date: '2026-12-22', author: 'klausluo', subject: 'fix: treat transient Windows lock errors as retryable in search-index lock' },
      { sha: 'abee9ac', date: '2026-12-22', author: 'klausluo', subject: 'test: widen search-index lock wait budget (Windows 22.x CI flake)' },
      {
        sha: '311e32b',
        date: '2026-12-22',
        author: 'klausluo',
        subject: 'fix: P2 cleanup — job ownerPid, tool jobConflict, search-index lock, storage clean leftovers, a11y nested controls'
      },
      {
        sha: 'eac2c96',
        date: '2026-12-22',
        author: 'klausluo',
        subject: 'feat: P1 batch — ask-all as a cancellable job, cross-video Q&A UI, job re-attach, import lock/cover SSRF, docs drift guards'
      },
      {
        sha: '7f3f830',
        date: '2026-12-22',
        author: 'klausluo',
        subject: 'fix: post-v0.6.0 audit — poison .meta.lock spin, search index cold-start race, hidden progress tab; docs drift + release cadence policy'
      }
    ],
    branches: [{ name: 'main', sha: '0000000', date: '2026-12-23' }],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\rea': {
    name: 'rea',
    dir: 'D:\\Projects\\rea',
    branch: 'master',
    detached: false,
    hasCommits: true,
    upstream: '',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '44e6000', date: '2026-11-17', author: 'Administrator', subject: 'docs: DSH gateway incompatibility with REA allOf tool schemas' },
    remote: '',
    slug: '',
    platform: '',
    commits: [
      { sha: '44e6000', date: '2026-11-17', author: 'Administrator', subject: 'docs: DSH gateway incompatibility with REA allOf tool schemas' },
      { sha: '87c4165', date: '2026-11-17', author: 'Administrator', subject: 'trace: authorization flow via persistent REA MCP session' },
      { sha: '18657f4', date: '2026-11-16', author: 'Administrator', subject: 'analysis: ZZReadBook component inventory + environment pitfalls' },
      { sha: 'd7dc619', date: '2026-11-16', author: 'Administrator', subject: 'init: rea project (workspace + source snapshot)' }
    ],
    branches: [{ name: 'master', sha: '0000000', date: '2026-11-17' }],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\work\\datakit': {
    name: 'datakit',
    dir: 'D:\\Projects\\work\\datakit',
    branch: 'main',
    detached: false,
    hasCommits: true,
    upstream: 'origin/main',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '31969e4', date: '2026-11-17', author: 'klausluo', subject: 'fix(test): 补齐 test_universe_classes.py 缺失的 os import（集成校验发现 F821）' },
    remote: 'git@gitee.com:klausluo/datakit.git',
    slug: 'klausluo/datakit',
    platform: 'gitee',
    commits: [
      { sha: '31969e4', date: '2026-11-17', author: 'klausluo', subject: 'fix(test): 补齐 test_universe_classes.py 缺失的 os import（集成校验发现 F821）' },
      { sha: '3404069', date: '2026-11-17', author: 'klausluo', subject: 'merge: 合入 joliexu-dev 必要修复（湖仓改名对齐 / 严格读取 / 空股票池修复）' },
      { sha: '621ee60', date: '2026-11-17', author: 'joliexu', subject: 'chore: 同步本地工作区变更（api/io/utils/plugins 与单测）' },
      { sha: '862d386', date: '2026-11-17', author: 'Developer', subject: 'fix(tick): _read_csv_projected 投影读两处 schema 推断 bug' },
      { sha: 'ed907fc', date: '2026-11-02', author: 'joliexu', subject: 'test(universe): mocked 单测覆盖组合式 universe 并纳入 85% 核心门禁' },
      { sha: 'cec5d45', date: '2026-11-02', author: 'joliexu', subject: 'fix: 审计遗留批次——兼容性/测试可移植性/口径归一/元数据与告警' },
      { sha: '056c4e3', date: '2026-10-27', author: 'joliexu', subject: 'chore: bump version to 0.2.18' },
      { sha: 'd331750', date: '2026-10-27', author: 'joliexu', subject: 'docs(finq): 记录 l2_tick 现存分区沪市时间戳缺陷 + CHANGELOG 0.2.18' }
    ],
    branches: [
      { name: 'integrate/necessary-to-main', sha: '0000000', date: '2026-11-17' },
      { name: 'main', sha: '0000000', date: '2026-11-17' }
    ],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\work\\factorkit': {
    name: 'factorkit',
    dir: 'D:\\Projects\\work\\factorkit',
    branch: 'master',
    detached: false,
    hasCommits: true,
    upstream: 'origin/master',
    ahead: 0,
    behind: 0,
    changed: [
      { code: 'M', file: 'scripts/check_finq_mapping_proto.py' },
      { code: 'M', file: 'scripts/finq_proto_index.py' },
      { code: 'M', file: 'scripts/gen_finq_field_mapping.py' },
      { code: 'M', file: 'scripts/refresh_finq_proto_snapshot.py' }
    ],
    lastCommit: { sha: '2d716391', date: '2026-12-06', author: 'klausluo', subject: "Merge remote-tracking branch 'origin/master'" },
    remote: 'git@gitee.com:klausluo/factorkit.git',
    slug: 'klausluo/factorkit',
    platform: 'gitee',
    commits: [
      { sha: '2d716391', date: '2026-12-06', author: 'klausluo', subject: "Merge remote-tracking branch 'origin/master'" },
      { sha: '662d83a1', date: '2026-12-06', author: 'klausluo', subject: 'chore: bump factorkit version to 0.1.21' },
      { sha: '83a2a405', date: '2026-12-06', author: 'klausluo', subject: 'docs(architecture): 修正 N-05 剩余因子计数（25 文件含 1 个诊断器，24 信号因子已修 4）' },
      { sha: '8b8080b8', date: '2026-12-06', author: 'klausluo', subject: 'docs(architecture): 剩余读取路径问题的复核结论与推进计划' },
      { sha: '661a45cc', date: '2026-12-06', author: 'klausluo', subject: "Merge branch 'fix/issue-SEM-07'" },
      { sha: '4d724c47', date: '2026-12-06', author: 'klausluo', subject: 'fix(factors): 三个 HF 因子面板缺失时返回空信号（SEM-07）' },
      { sha: 'ce88a3b0', date: '2026-12-06', author: 'klausluo', subject: "Merge branch 'fix/issue-SEM-06'" },
      { sha: 'ebff4444', date: '2026-12-06', author: 'klausluo', subject: 'fix(hf): 重名列丢弃时告警一次（SEM-06）' }
    ],
    branches: [{ name: 'master', sha: '0000000', date: '2026-12-06' }],
    numstat: [
      { add: 3, del: 3, file: 'scripts/check_finq_mapping_proto.py' },
      { add: 38, del: 1, file: 'scripts/finq_proto_index.py' },
      { add: 7, del: 3, file: 'scripts/gen_finq_field_mapping.py' },
      { add: 7, del: 6, file: 'scripts/refresh_finq_proto_snapshot.py' }
    ],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\work\\finq-arch-wiki': {
    name: 'finq-arch-wiki',
    dir: 'D:\\Projects\\work\\finq-arch-wiki',
    branch: 'migration/ideal-structure',
    detached: false,
    hasCommits: true,
    upstream: 'origin/migration/ideal-structure',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '1994c3a', date: '2026-12-08', author: 'klausluo', subject: 'fix(deploy): 运行时补 fontconfig，配置注释对齐 runbook' },
    remote: 'git@gitee.com:finq/finq-wiki-platform.git',
    slug: 'finq/finq-wiki-platform',
    platform: 'gitee',
    commits: [
      { sha: '1994c3a', date: '2026-12-08', author: 'klausluo', subject: 'fix(deploy): 运行时补 fontconfig，配置注释对齐 runbook' },
      { sha: 'a891786', date: '2026-12-08', author: 'klausluo', subject: 'feat(tooling): 门禁把警告也作为阻断，check-bindings 补齐开关' },
      { sha: '1ad07d5', date: '2026-12-08', author: 'klausluo', subject: 'docs(deploy): 整合 compose 部署与运行指南' },
      { sha: '7537907', date: '2026-12-08', author: 'klausluo', subject: 'docs: 补 compose 首次部署与恢复分支，登记本轮部署加固问题' },
      { sha: 'dbe0ca5', date: '2026-12-08', author: 'klausluo', subject: 'feat(tooling): 脚本站点 ID 走环境变量，门禁覆盖后端类型与生成物' },
      { sha: '0b164bd', date: '2026-12-08', author: 'klausluo', subject: 'chore(deps): 覆盖规则移入 workspace，清理子包无效安装脚本配置' },
      { sha: '8c91dca', date: '2026-12-08', author: 'klausluo', subject: 'feat(deploy): 镜像改 pnpm deploy 单一依赖源，补齐首装与健康检查' },
      { sha: '1b7095c', date: '2026-12-08', author: 'klausluo', subject: 'fix(session): 会话密钥支持环境注入，登录轮换会话并跳转配置化门户' }
    ],
    branches: [
      { name: 'integration/knowledge-base', sha: '0000000', date: '2026-12-08' },
      { name: 'master', sha: '0000000', date: '2026-12-08' },
      { name: 'migration/ideal-structure', sha: '0000000', date: '2026-12-08' },
      { name: 'task/bindings', sha: '0000000', date: '2026-12-08' },
      { name: 'task/compiler', sha: '0000000', date: '2026-12-08' },
      { name: 'task/content', sha: '0000000', date: '2026-12-08' },
      { name: 'task/deploy', sha: '0000000', date: '2026-12-08' },
      { name: 'task/mcp', sha: '0000000', date: '2026-12-08' },
      { name: 'task/ops', sha: '0000000', date: '2026-12-08' },
      { name: 'task/release', sha: '0000000', date: '2026-12-08' },
      { name: 'upgrade/wikijs-3.0-stable', sha: '0000000', date: '2026-12-08' }
    ],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\work\\finq-data': {
    name: 'finq-data',
    dir: 'D:\\Projects\\work\\finq-data',
    branch: 'fix/review-2026-12',
    detached: false,
    hasCommits: true,
    upstream: '',
    ahead: 0,
    behind: 0,
    changed: [
      { code: 'M', file: 'docs/known_issues.md' },
      { code: 'M', file: 'docs/research/scheduled-ingest-compose-20261221.md' },
      { code: 'M', file: 'docs/structure/08-运维脚本清单.md' },
      { code: 'M', file: 'ops/README.md' },
      { code: '??', file: 'ops/services/monitor_server_watch.py' },
      { code: '??', file: 'tests/test_monitor_server_watch.py' }
    ],
    lastCommit: { sha: 'af1a4426', date: '2026-12-23', author: 'klausluo', subject: 'feat(ops): add finq-monitor /api/health probe, systemd timer and tests' },
    remote: 'git@gitee.com:joliexu/finq-data.git',
    slug: 'joliexu/finq-data',
    platform: 'gitee',
    commits: [
      { sha: 'af1a4426', date: '2026-12-23', author: 'klausluo', subject: 'feat(ops): add finq-monitor /api/health probe, systemd timer and tests' },
      { sha: '323f5bc1', date: '2026-12-23', author: 'klausluo', subject: 'docs(monitor): confirm warning-severity fix on build44 with full test count' },
      { sha: 'e315bfea', date: '2026-12-23', author: 'klausluo', subject: 'fix(monitor): separate warning-severity rules from failed cases; mark unavailable daily report' },
      { sha: 'd7071a4a', date: '2026-12-23', author: 'klausluo', subject: 'docs(ops): record 20261223 day rollover, DML factorkit venv assessment, heartbeat semantics note' },
      { sha: 'ce0f8382', date: '2026-12-23', author: 'klausluo', subject: 'fix(monitor): resolve mypy regression in _latest_rule_rows and heartbeat import' },
      { sha: '1fafb799', date: '2026-12-22', author: 'klausluo', subject: 'docs(monitor): record forced corrected daily report push and final metadata/heartbeat verification' },
      { sha: '3bf5538c', date: '2026-12-22', author: 'klausluo', subject: 'fix(monitor): batch replayed monitor_sink records and replay before metric aggregation' },
      { sha: '364441db', date: '2026-12-22', author: 'klausluo', subject: 'docs(schedule): record natural 22:30 DML tick SUCCESS and FACTORKIT_PYTHON failure' }
    ],
    branches: [
      { name: 'feat/finq-ingest-integration', sha: '0000000', date: '2026-12-23' },
      { name: 'feat/raw-layer', sha: '0000000', date: '2026-12-23' },
      { name: 'fix/review-2026-12', sha: '0000000', date: '2026-12-23' },
      { name: 'main', sha: '0000000', date: '2026-12-23' },
      { name: 'migration/ideal-architecture', sha: '0000000', date: '2026-12-23' },
      { name: 'refactor/dir-consolidation', sha: '0000000', date: '2026-12-23' }
    ],
    numstat: [
      { add: 1, del: 0, file: 'docs/known_issues.md' },
      { add: 12, del: 0, file: 'docs/research/scheduled-ingest-compose-20261221.md' },
      { add: 4, del: 3, file: 'docs/structure/08-运维脚本清单.md' },
      { add: 1, del: 0, file: 'ops/README.md' }
    ],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\work\\finq-docs': {
    name: 'finq-docs',
    dir: 'D:\\Projects\\work\\finq-docs',
    branch: 'master',
    detached: false,
    hasCommits: true,
    upstream: 'origin/master',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '55a06a4', date: '2026-10-01', author: 'joliexu', subject: 'chore: 新增 pyproject.toml — 作为 finq-quant uv workspace 虚拟成员(不打包, spider 仅用标准库)' },
    remote: 'joliexu:/data/projects/finq-quant/finq-docs',
    slug: '',
    platform: '',
    commits: [
      { sha: '55a06a4', date: '2026-10-01', author: 'joliexu', subject: 'chore: 新增 pyproject.toml — 作为 finq-quant uv workspace 虚拟成员(不打包, spider 仅用标准库)' },
      { sha: '8dd098c', date: '2026-10-01', author: 'joliexu', subject: '新增财汇数据字典爬虫及爬取文档' },
      { sha: '20ed356', date: '2026-09-22', author: 'joliexu', subject: '新增聚源数据字典爬虫及全量重爬文档' },
      { sha: 'f50ad21', date: '2026-09-20', author: 'joliexu', subject: '新增聚宽 API 文档爬虫及爬取文档' },
      { sha: '0dced3f', date: '2026-08-08', author: 'joliexu', subject: 'docs: 新增野尘数据字典文档及爬虫' },
      { sha: '2acc531', date: '2026-08-07', author: 'joliexu', subject: 'docs: 初始化金融数据接口文档库' }
    ],
    branches: [{ name: 'master', sha: '0000000', date: '2026-10-01' }],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\work\\finq-ingest': {
    name: 'finq-ingest',
    dir: 'D:\\Projects\\work\\finq-ingest',
    branch: 'master',
    detached: false,
    hasCommits: true,
    upstream: 'origin/master',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '88e6b07', date: '2026-12-21', author: 'klausluo', subject: 'docs: 版本基线更新到 v0.12.10 · master@bd4189c' },
    remote: 'git@gitee.com:klausluo/finq-ingest.git',
    slug: 'klausluo/finq-ingest',
    platform: 'gitee',
    commits: [
      { sha: '88e6b07', date: '2026-12-21', author: 'klausluo', subject: 'docs: 版本基线更新到 v0.12.10 · master@bd4189c' },
      { sha: 'bd4189c', date: '2026-12-21', author: 'klausluo', subject: 'chore(release): 0.12.10' },
      { sha: '9139790', date: '2026-12-21', author: 'klausluo', subject: 'docs(ISSUE-198): 记录 expected_rows 重校准证据、范围与审计复跑结果' },
      { sha: '1b6192e', date: '2026-12-21', author: 'klausluo', subject: 'fix(ISSUE-198): 按 2025–2026 生产证据重校准 15 个接口 expected_rows' },
      { sha: '60e67d6', date: '2026-12-20', author: 'klausluo', subject: 'docs(CHANGELOG): 补 ISSUE-197 条目并修正采集数 1830' },
      { sha: 'e06cde9', date: '2026-12-20', author: 'klausluo', subject: 'chore(release): 合入 ISSUE-197 后刷新门禁数字（收集 1830 项）' },
      { sha: '2b22010', date: '2026-12-20', author: 'klausluo', subject: "Merge branch 'fix/ISSUE-197' into integrate/v0.12.9" },
      { sha: '6f3dd81', date: '2026-12-20', author: 'klausluo', subject: 'fix(ISSUE-197): R3 审计侧接线与日期轴/日历兜底' }
    ],
    branches: [
      { name: 'backup/lead-2026-12-01', sha: '0000000', date: '2026-12-21' },
      { name: 'backup/pre-integrate-20261220', sha: '0000000', date: '2026-12-21' },
      { name: 'backup/pre-squash-29', sha: '0000000', date: '2026-12-21' },
      { name: 'klausluo', sha: '0000000', date: '2026-12-21' },
      { name: 'master', sha: '0000000', date: '2026-12-21' }
    ],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\work\\finq-lhb': {
    name: 'finq-lhb',
    dir: 'D:\\Projects\\work\\finq-lhb',
    branch: 'master',
    detached: false,
    hasCommits: true,
    upstream: 'origin/master',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: 'dbd9929', date: '2026-09-29', author: 'joliexu', subject: 'docs: 技术架构与前端网页结构文档' },
    remote: 'joliexu:/data/projects/finq-lhb',
    slug: '',
    platform: '',
    commits: [
      { sha: 'dbd9929', date: '2026-09-29', author: 'joliexu', subject: 'docs: 技术架构与前端网页结构文档' },
      { sha: '06aa49d', date: '2026-09-29', author: 'joliexu', subject: 'fix: SSO 信任任意门户用户名；移除本地密码体系残留' },
      { sha: 'd7d5bcf', date: '2026-09-17', author: 'joliexu', subject: 'feat: 移动端响应式适配(断点hook/页面与组件微调)与approve-vip脚本' },
      { sha: '1afcabc', date: '2026-09-17', author: 'joliexu', subject: 'feat(v9.0): 移除本站登录校验,接入门户统一登录SSO' },
      {
        sha: '0c7f5a8',
        date: '2026-08-17',
        author: 'joliexu',
        subject: 'fix: 用户存储按文件mtime热重载(CLI/管理接口审批即时生效,无需重启服务);修复approve/reset CLI的pnpm传参(--)问题'
      },
      { sha: 'e9df70b', date: '2026-08-17', author: 'joliexu', subject: 'feat: 新增重置密码CLI(reset:user),账号密码仅存scrypt哈希无法查看只能重置' },
      {
        sha: '327103e',
        date: '2026-08-17',
        author: 'joliexu',
        subject:
          'feat(v8.0): VIP申请制(邮箱注册+管理员审批,未开通拒绝访问全站);IP/账号/登录防爆破三级限流;scrypt密码+HMAC令牌+安全响应头;登录/申请页+路由守卫;管理员审批CLI与HTTP接口;修复最新交易日探测(数据源无数据时回退)与tushare空缓存保护'
      },
      {
        sha: 'f73839b',
        date: '2026-08-16',
        author: 'joliexu',
        subject:
          'feat(v7.0): 晋级率单位修复(13.5%而非0.14%)+展开区代码列加宽;题材榜单按成分股龙虎榜计算总/游资/机构三净额;题材详情个股纵向一行一个+柱状图统一蓝色;游资库增加状态筛选'
      }
    ],
    branches: [{ name: 'master', sha: '0000000', date: '2026-09-29' }],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\work\\finq-monitor': {
    name: 'finq-monitor',
    dir: 'D:\\Projects\\work\\finq-monitor',
    branch: 'master',
    detached: false,
    hasCommits: true,
    upstream: 'origin/master',
    ahead: 0,
    behind: 0,
    changed: [{ code: '??', file: 'sdk/python/build/' }],
    lastCommit: { sha: 'af20480', date: '2026-11-17', author: 'joliexu', subject: 'docs: 更新 readme.md' },
    remote: 'git@gitee.com:joliexu/finq-monitor.git',
    slug: 'joliexu/finq-monitor',
    platform: 'gitee',
    commits: [
      { sha: 'af20480', date: '2026-11-17', author: 'joliexu', subject: 'docs: 更新 readme.md' },
      { sha: '6ccde53', date: '2026-10-18', author: 'joliexu', subject: 'docs: 更新 ODS 日频任务示例名称' },
      {
        sha: 'a5f673e',
        date: '2026-10-03',
        author: 'joliexu',
        subject: 'feat: 任务执行页新增「查看报告」列 — 任务ID右侧, 按 fdate+ftask_id 拼接 https://monitor.finq.chat/daily/report 链接直达飞书推送的报告页'
      },
      {
        sha: '8baf950',
        date: '2026-10-01',
        author: 'joliexu',
        subject:
          'chore: 消除 /data/projects/finq-quant 硬编码 — server reportDir 改 FINQ_REPORT_DIR env(默认按代码位置推导 finq-report); clean_*.sh 的 MYSQL_BASE 按脚本位置推导可覆盖; finq-monitor-server.service 改 envsubst 模板; .env.example 同步'
      },
      {
        sha: '01fe8d2',
        date: '2026-10-01',
        author: 'joliexu',
        subject: 'chore: gitignore 增加 *.egg-info/(finq-monitor-sdk 被 finq-quant uv workspace 以 editable 安装后产生的构建产物)'
      },
      { sha: '495d4df', date: '2026-09-27', author: 'joliexu', subject: 'feat: /daily/report 静态报告页(从 finq-report/monitor-report 读取)' },
      { sha: '935d31b', date: '2026-09-27', author: 'joliexu', subject: 'feat: 新增 clean_all_exe.sh(清空 task/rule/daily_metric/factor_exe/strategy_exe 执行记录)' },
      { sha: '7a557c3', date: '2026-09-27', author: 'joliexu', subject: 'fix: 任务执行/用例执行页 数据日期默认范围 3→7 天(覆盖周末/节假日 T-1 交易日错位)' }
    ],
    branches: [{ name: 'master', sha: '0000000', date: '2026-11-17' }],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\work\\finq-push': {
    name: 'finq-push',
    dir: 'D:\\Projects\\work\\finq-push',
    branch: 'main',
    detached: false,
    hasCommits: true,
    upstream: 'origin/main',
    ahead: 1,
    behind: 0,
    changed: [],
    lastCommit: { sha: 'c148c28', date: '2026-12-22', author: 'klausluo', subject: 'fix(template): keep reserved table context when payload has table field' },
    remote: 'git@gitee.com:joliexu/finq-push.git',
    slug: 'joliexu/finq-push',
    platform: 'gitee',
    commits: [
      { sha: 'c148c28', date: '2026-12-22', author: 'klausluo', subject: 'fix(template): keep reserved table context when payload has table field' },
      { sha: '3ca2e0a', date: '2026-11-17', author: 'joliexu', subject: 'docs: 更新 README.md' },
      { sha: '857974a', date: '2026-11-03', author: 'joliexu', subject: 'feat: 配置 finq-push systemd 常驻服务' },
      {
        sha: '55fe99c',
        date: '2026-10-01',
        author: 'joliexu',
        subject:
          'refactor: 彻底移除 duckdb 依赖 — 删除 DuckDBMonitorStore(store.py 仅保留各后端共用的明细构造逻辑); Snapshot RPC 改为空实现(MySQL 跨进程直连无需文件快照, 仅返回行数保持协议兼容); pyproject 移除 duckdb 依赖; 测试改用 MySQLMonitorStore + sqlite 文件库注入(gRPC worker 线程下 :memory: 每连接一库会丢表); test_monitor_store.py 改写为 test_monitor_detail.py(共享逻辑), 存储行为由 test_store_mysql.py 覆盖'
      },
      {
        sha: '9e8b96f',
        date: '2026-10-01',
        author: 'joliexu',
        subject:
          'chore: 消除硬编码 + 移除 DuckDB 回退后端 — push.yaml 路径改相对项目根解析(load_config 统一处理, 与 cwd 无关, 废弃 FINQ_PUSH_ROOT); monitor.duckdb_path 配置删除, backend 仅支持 mysql(DuckDBMonitorStore 类保留供单测注入); mysql 脚本与 mysql-control 镜像改为按脚本位置推导 MYSQL_BASE; finq-mysql.service 改 envsubst 模板; README/deploy 文档同步'
      },
      {
        sha: 'f0d7674',
        date: '2026-10-01',
        author: 'joliexu',
        subject:
          'chore: 纳入 finq-quant uv workspace — pb2 改用统一环境 grpcio-tools 1.81.1(protobuf 6.x) 重新生成, 修复与 dagster 锁定 protobuf<7 的运行时不兼容(6.x gencode 在 6.x/7.x runtime 均可加载); gen_proto.sh 默认解释器改指 workspace 顶层 .venv 防复发'
      },
      { sha: 'cbd86d3', date: '2026-09-28', author: 'joliexu', subject: 'chore: finq_push_server.log 移出版本控制并加入 .gitignore' },
      { sha: 'c411b59', date: '2026-09-28', author: 'joliexu', subject: 'fix: gRPC Send 响应使用落库明细行，fpush_id 可经 Qry 回查' }
    ],
    branches: [{ name: 'main', sha: '0000000', date: '2026-12-22' }],
    numstat: [],
    unpushed: [{ sha: 'c148c28', date: '2026-12-22', author: 'klausluo', subject: 'fix(template): keep reserved table context when payload has table field' }],
    stash: 0
  },
  'D:\\Projects\\work\\finq-wiki-content': {
    name: 'finq-wiki-content',
    dir: 'D:\\Projects\\work\\finq-wiki-content',
    branch: 'master',
    detached: false,
    hasCommits: true,
    upstream: 'origin/master',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '67a7dd2', date: '2026-12-08', author: 'migration', subject: 'docs(push): 回执页改名去掉顿号并同步引用' },
    remote: 'git@gitee.com:finq/finq-wiki-content.git',
    slug: 'finq/finq-wiki-content',
    platform: 'gitee',
    commits: [
      { sha: '67a7dd2', date: '2026-12-08', author: 'migration', subject: 'docs(push): 回执页改名去掉顿号并同步引用' },
      { sha: 'b307d79', date: '2026-12-07', author: 'migration', subject: 'docs: 依赖安装与构建统一走仓根 pnpm' },
      { sha: '9ad0b75', date: '2026-12-07', author: 'migration', subject: 'docs: 补充 docker compose 全栈部署方式' },
      { sha: '24b11db', date: '2026-12-07', author: 'migration', subject: 'docs: 清理指向已删除脚本、9x 目录与源码快照机制的旧引用' },
      { sha: '66cd477', date: '2026-12-06', author: 'migration', subject: 'docs: 下线源码快照机制，固定版本核对回同级源码仓' },
      { sha: '1af54c6', date: '2026-12-06', author: 'migration', subject: 'docs: 从 quant-docs 迁入平台分层与 riskkit 架构总览' },
      { sha: '161c638', date: '2026-12-06', author: 'migration', subject: 'docs: 应用仓更名为 finq-wiki-platform' },
      { sha: 'd1269ef', date: '2026-12-06', author: 'migration', subject: 'docs: 适配两仓与发布白名单' }
    ],
    branches: [{ name: 'master', sha: '0000000', date: '2026-12-08' }],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\work\\legacy': {
    name: 'legacy',
    dir: 'D:\\Projects\\work\\legacy',
    branch: 'develop',
    detached: false,
    hasCommits: true,
    upstream: 'origin/develop',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '0830d563', date: '2025-12-12', author: 'klausluo', subject: 'refactor: datapipe' },
    remote: 'git@gitee.com:quant_01/legacy.git',
    slug: 'quant_01/legacy',
    platform: 'gitee',
    commits: [
      { sha: '0830d563', date: '2025-12-12', author: 'klausluo', subject: 'refactor: datapipe' },
      { sha: '3442d585', date: '2025-12-11', author: 'klausluo', subject: 'refactor: datapipe' },
      { sha: 'ecc6169b', date: '2025-12-10', author: 'klausluo', subject: 'refactor: datapipe' },
      { sha: '9d5b8f59', date: '2025-12-10', author: 'klausluo', subject: 'refactor: datapipe' },
      { sha: 'bbcb4c40', date: '2025-12-10', author: 'klausluo', subject: 'refactor: catalogkit and quantkit' },
      { sha: '0eb650e4', date: '2025-12-10', author: 'klausluo', subject: 'refactor: catalogkit and quantkit' },
      { sha: '13258126', date: '2025-12-10', author: 'klausluo', subject: 'refactor: catalogkit and quantkit' },
      { sha: '3ac3524c', date: '2025-12-10', author: 'klausluo', subject: 'refactor: catalogkit and quantkit' }
    ],
    branches: [{ name: 'develop', sha: '0000000', date: '2025-12-12' }],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\work\\mantis': {
    name: 'mantis',
    dir: 'D:\\Projects\\work\\mantis',
    branch: 'develop',
    detached: false,
    hasCommits: true,
    upstream: 'origin/develop',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: 'a0525fa', date: '2026-03-05', author: 'klausluo', subject: 'fix: 整合引擎/券商/配置/数据层与 Claude 配置迁移' },
    remote: 'git@gitee.com:quant_01/mantis.git',
    slug: 'quant_01/mantis',
    platform: 'gitee',
    commits: [
      { sha: 'a0525fa', date: '2026-03-05', author: 'klausluo', subject: 'fix: 整合引擎/券商/配置/数据层与 Claude 配置迁移' },
      { sha: '0619e5e', date: '2026-02-10', author: 'klausluo', subject: 'feat(broker,universe): 券商网关重构 + Universe 模块 + 集成测试' },
      { sha: '308410b', date: '2026-02-10', author: 'klausluo', subject: 'refactor(broker)!: BrokerAdapter → BrokerGateway 完整重构' },
      { sha: '8e1ce46', date: '2026-02-10', author: 'klausluo', subject: 'refactor(broker): 统一 subscribe 接口' },
      { sha: '357b983', date: '2026-02-10', author: 'klausluo', subject: 'fix(broker): 修复测试和示例中的字段命名遗留问题' },
      { sha: '2c35426', date: '2026-02-10', author: 'klausluo', subject: 'fix(broker): 修复 ib_adapter.py get_snapshot 字段命名' },
      { sha: 'fbe6515', date: '2026-02-10', author: 'klausluo', subject: 'fix(broker): 修复字段命名不一致问题' },
      { sha: '1ebb615', date: '2026-02-10', author: 'klausluo', subject: 'refactor(broker)!: 统一字段命名 - 断崖式更新' }
    ],
    branches: [
      { name: 'develop', sha: '0000000', date: '2026-03-05' },
      { name: 'master', sha: '0000000', date: '2026-03-05' }
    ],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\work\\pycad': {
    name: 'pycad',
    dir: 'D:\\Projects\\work\\pycad',
    branch: 'master',
    detached: false,
    hasCommits: true,
    upstream: 'origin/master',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '7315101', date: '2025-07-12', author: 'klausluo', subject: 'add deeplab' },
    remote: 'git@gitee.com:klausluo/pycad.git',
    slug: 'klausluo/pycad',
    platform: 'gitee',
    commits: [
      { sha: '7315101', date: '2025-07-12', author: 'klausluo', subject: 'add deeplab' },
      { sha: '5d5092c', date: '2025-07-12', author: 'klausluo', subject: 'add deeplab' },
      { sha: '6e39a8c', date: '2025-06-24', author: 'klausluo', subject: 'fixup! first commit' },
      { sha: 'ad1abbd', date: '2025-06-24', author: 'klausluo', subject: 'fixup! first commit' },
      { sha: '6966543', date: '2025-06-20', author: 'klausluo', subject: 'fixup! first commit' },
      { sha: '1ded311', date: '2025-06-20', author: 'klausluo', subject: 'fixup! first commit' },
      { sha: '7db40c1', date: '2025-06-16', author: 'klausluo', subject: 'fixup! first commit' },
      { sha: '8c0a1f7', date: '2025-06-15', author: 'klausluo812', subject: 'fixup! first commit' }
    ],
    branches: [{ name: 'master', sha: '0000000', date: '2025-07-12' }],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\work\\quant-docs': {
    name: 'quant-docs',
    dir: 'D:\\Projects\\work\\quant-docs',
    branch: 'main',
    detached: false,
    hasCommits: true,
    upstream: 'origin/main',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '7435e78', date: '2026-11-14', author: 'klausluo', subject: 'chore: 配置 gitee 仓库链接与页面编辑入口' },
    remote: 'git@gitee.com:klausluo/quant-docs.git',
    slug: 'klausluo/quant-docs',
    platform: 'gitee',
    commits: [
      { sha: '7435e78', date: '2026-11-14', author: 'klausluo', subject: 'chore: 配置 gitee 仓库链接与页面编辑入口' },
      { sha: '4417dcb', date: '2026-11-10', author: 'klausluo', subject: 'chore: 加版本矩阵与文档校验门禁，收敛子模块为唯一工作副本' },
      { sha: '373c6c4', date: '2026-11-10', author: 'klausluo', subject: 'refactor: 子模块收敛到 sources/ 目录并同步文档路径' },
      { sha: 'a647539', date: '2026-11-09', author: 'klausluo', subject: 'docs: 修正风险训练与组合优化的职责口径' },
      { sha: '0e9745f', date: '2026-11-09', author: 'klausluo', subject: 'docs: 初始化量化文档中心（datakit/factorkit/riskkit 子模块 + 架构图 + 量化文档）' }
    ],
    branches: [{ name: 'main', sha: '0000000', date: '2026-11-14' }],
    numstat: [],
    unpushed: [],
    stash: 0
  },
  'D:\\Projects\\work\\riskkit': {
    name: 'riskkit',
    dir: 'D:\\Projects\\work\\riskkit',
    branch: 'main',
    detached: false,
    hasCommits: true,
    upstream: 'origin/main',
    ahead: 0,
    behind: 0,
    changed: [],
    lastCommit: { sha: '13a9030', date: '2026-11-17', author: 'joliexu', subject: 'docs: 更新 README 与 CLAUDE.md' },
    remote: 'git@gitee.com:klausluo/riskkit.git',
    slug: 'klausluo/riskkit',
    platform: 'gitee',
    commits: [
      { sha: '13a9030', date: '2026-11-17', author: 'joliexu', subject: 'docs: 更新 README 与 CLAUDE.md' },
      { sha: '18eabc8', date: '2026-10-20', author: 'klausluo', subject: 'fix: 回填按日期段裁剪 target 并修复共享读权限' },
      { sha: '7c12029', date: '2026-10-18', author: 'klausluo', subject: 'chore: bump riskkit version to 0.5.0' },
      { sha: '78df7d7', date: '2026-10-18', author: 'klausluo', subject: 'fix: DatakitCalendar.get_trading_dates 的 before 参数向未来推（与 Protocol/mock 语义相反）' },
      { sha: '8c3e842', date: '2026-10-18', author: 'klausluo', subject: 'refactor: 删除 evaluation.backtest.get_returns deprecated 别名（0 消费者）' },
      { sha: 'c3f0965', date: '2026-10-18', author: 'klausluo', subject: 'chore: 清理 _CachePlan._resolved 死分支（部分命中改造后无写入方）' },
      { sha: '7be2666', date: '2026-10-18', author: 'klausluo', subject: 'fix: contract_returns 加外部输入唯一性守卫' },
      { sha: 'dc1917f', date: '2026-10-18', author: 'klausluo', subject: 'fix: eigen_debias 合并补 assert_unique_index 守卫（与 factor_nw/specific_nw 对齐）' }
    ],
    branches: [{ name: 'main', sha: '0000000', date: '2026-11-17' }],
    numstat: [],
    unpushed: [],
    stash: 0
  }
}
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
    local: LOCAL_SNAPSHOT,
    'local/repo': (q) => LOCAL_DETAILS[q.dir] || Object.values(LOCAL_DETAILS)[0],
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
  await ui.clickButton('远端 Issue / PR')
  await ui.flush()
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
          localRoots: ['D:/Projects', 'D:/Projects/work'],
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

async function renderLocal({ theme = 'light', pick = 'factorkit' } = {}) {
  let html = ''
  await withUi(baseRoutes(true), async (ui) => {
    await ui.clickButton('刷新')
    await ui.flush()
    if (pick) {
      const repo = LOCAL_SNAPSHOT.repos.find((r) => r.name === pick)
      if (repo) {
        await ui.clickButton(repo.name)
        await ui.flush()
      }
    }
    html = snapshot(ui, theme)
  })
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

if (want('local-home-light') || want('local-home-dark') || want('local-home-narrow')) {
  emit('local-home-light', await renderLocal({ theme: 'light', pick: 'factorkit' }), 1440, 1100)
  emit('local-home-dark', await renderLocal({ theme: 'dark', pick: 'finq-data' }), 1440, 1100)
  emit('local-home-narrow', await renderLocal({ theme: 'light', pick: 'factorkit' }), 760, 1240)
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
if (want('settings-light')) emit('settings-light', await renderSettings(), 1440, 1560)
if (want('settings-dark')) emit('settings-dark', await renderSettingsDark(), 1440, 1560)

fs.rmSync(tmpDir, { recursive: true, force: true })
if (!results.length) {
  process.stderr.write('no shots matched: ' + [...only].join(', ') + '\n')
  process.exitCode = 1
}
