# 变更记录

dsh-tracker 的重要变更，遵循 [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) 与 [Semantic Versioning](https://semver.org/)。TypeScript 重写版从 **0.1.0** 起算一条新的版本线：重写前的 JavaScript 项目历史与 tag 不属于本仓库历史，仅保留在仓库外的本地备份 bundle 中。

## [Unreleased]

_尚未有未发布改动。_

## [0.1.3] - 2026-12-29

### Added

- 工单新增可选 `baseRef`（如 `origin/main`）作为 worktree 起始 ref，`ticket_create` / `flow_start` 均可指定，非法或无法解析时回落默认基线并记 warning。
- 新增 `ticketWaitForChecks`（默认关闭）、`ticketChecksTimeoutSec`（600 秒）、`ticketChecksIntervalSec`（30 秒）与设置页开关：自动开出 PR 后用只读适配器能力轮询 CI 检查，结果写入工单与 flow，超时或失败只记 warning，不影响工单状态、不自动合并。
- flow 新增 `checks-waiting` / `checks-failed` 阶段与 CI 检查明细；`tracker` 工具 schema 新增 `baseRef` 可选参数。
- 新增 `docs/DOCS_STANDARD.md` 定义 README / CHANGELOG 写法与文档守卫。

### Changed

- README 按 DSH 官方插件模板约束收敛为固定章节骨架，配置全表、工具 action 全表与引擎实现细节下沉到 `docs/`；README.en 章节同步，locale 描述补全用法、入口与限制。
- CHANGELOG 改写为 Keep a Changelog 六类分类、统一中文、只记用户可感知变化；验证证据与测试数留在 `docs/VERIFICATION.md`，发版流程留在 `docs/ITERATION.md`。


## [0.1.2] - 2026-12-25

### Added

- 新增真实 GitHub 只读冒烟脚本，可通过插件自身路由处理器只读调用 status / projects / issues / milestones / pulls。
- 新增 `POST /api/dsh-tracker/ticket/sessions/archive` 与 `tracker` action `ticket_sessions_archive`，可一次性归档历史工单 worker 会话，`dryRun` 只列出会话 id。
- 新增 `ticketArchiveSession` 配置（默认开启）与设置页开关，工单结算后自动归档 worker 会话，避免会话列表堆积；归档失败只记 warning，不影响工单状态。
- 设置页开关改用 DSH 官方 `Switch` 契约（`role=switch` / `aria-checked` / `aria-label`，写入期间 disabled）。
- 新增 `README.zh.md` 中文入口并纳入打包文件清单。
- CI 现在先执行 `pnpm run build` 再执行 `check`（含 4 个矩阵 job）。
- 新增测试，覆盖拆分后的 zh/en 字典 key 一致、`allowRepos` 默认拒绝 / 通配 / 精确白名单、官方 locale namespace 与字典、native Config、打包合规、UI 复用与文档结构守卫。

### Changed

- **破坏性**：`allowRepos` 为空时由「不限制任何可写仓库」改为「拒绝所有写」，需要旧行为的请在配置中显式填 `['*']`（不推荐），推荐按 `owner/repo` 精确列出可写仓库；策略判定、设置页校验、客户端可选仓库与 `status` 文案已同步。
- 六个一级页签按「工作区（我的项目 / 远端 / 里程碑）· 协作（工单 / 待我处理）· 洞察（汇总 / 报表）」分组，用分隔线与 `aria-label` 明示，窄屏保持横向滚动。
- 远端 Issue / PR 页签新增全宽平台导航条（「全部 / GitHub / Gitee / 工蜂」带色点与仓库计数、选中态明确），账号状态收紧为紧凑 chip，左侧仓库列表按平台分组并显示组标题与数量，移除卡片内重复的平台筛选。
- 里程碑提为一级页签，成为查看 / 新建 / 编辑 / 删除的唯一管理入口；远端页签的二级 Milestone tab 移除并给出指路说明，跨仓库进度汇总仍在「汇总 / 报表」。
- 「复盘」改名「汇总 / 报表」，页内明示「只读统计报表、不写远端、不记录回顾结论」。
- 客户端语言判定改用 DSH 官方 locale 服务注册字典并绑定 `t`，语言切换时刷新；client factory 声明 `inject: ['slots', 'layout', 'locale']`，四个 slot 注册带 `locale` 命名空间。
- 新增 native `Config` schema（`writeEnabled` / `agentWrites` / `dryRun` 带默认值与类型校验），由 DSH 在激活时校验 profile 行；`@deepseek-ai/schemastery` 声明为 peerDependency 并在打包时标为 external。
- `dsh.client.inject` 声明官方 locale / ui-layout / ui-renderer / ui-sidebar / ui-settings 包，确保 locale 基础设施先于本插件激活。
- 样式去掉字面色与 `var()` 字面回退，成功 / 失败 / 待定 / 合并色统一改用 `--dsw-alias-state-*` 与派生 `--dtr-*` token；导航条 CSS 只用 `--dsw-alias-*` 派生 token，窄屏隐藏 hint。
- `src/client/i18n.ts` 拆为 `i18n.zh.ts` / `i18n.en.ts` 字典与极薄 plumbing；`src/host/services/tickets.ts` 的纯执行 helper 移到 `src/host/services/ticket-runner.ts`，外部 import 面不变、行为零变化。
- 文档治理：三个 README 的主从关系与文档索引统一，README 不再复述测试数，误入版本记录的发版流程移到 `docs/ITERATION.md`，新增 `docs/VERIFICATION.md` 作为测试数与证据唯一来源，并新增文档结构守卫。`docs/VERIFICATION.md` 补记真实 GitHub 只读冒烟证据与真实 DSH 窗口的无障碍树观测记录。

### Fixed

- 修复 CI 的 `pnpm pack --dry-run` 在 pnpm 10 下不可用的问题，改为 `npm pack --dry-run`。
- 修复工蜂自动 PR 测试假设初始分支为 `main` 的问题，测试现固定 `git init -q -b main`。
- 修复 CI 在干净 checkout 上因 `dist/` 被忽略而必然失败的 `build:check`。

## [0.1.1] - 2026-12-24

### Added

- 新增 `docs/API.md` 记录全部 HTTP 路由，新增 `docs/VERIFICATION.md` 记录本地检查、真实工蜂只读证据与未验证项；重写 `docs/ARCHITECTURE.md` 与 `docs/ITERATION.md` 说明当前分层、平台差异与发版 / 回滚流程。
- 重写 README.md 与 README.en.md 以匹配当前功能集，移除过期的 issue 编号说明与重写前措辞，并更新 locale 的 meta 描述与 `tracker` 工具 / skill 文案。

### Changed

- 工蜂多级群组仓库（如 `gTenpayLctTeam/customer-service/fullm-biz/fullm-data-access`）现在可为 HTTP 路由、tracker 工具、工单与 flow、扫描、`allowRepos`、`ticketRepos` 及设置页使用，最多 20 段、总长 ≤ 500；GitHub / Gitee 仍固定 `owner/repo` 两段，不安全段（`.`、`..`、反斜杠、`?`、`#`、空白、`%`）在每一级都被拒绝。
- 工蜂 Issue / MR / Milestone 的网页跳转链接改用可读路径，不再显示 `%2F`。
- 工蜂 MR 的 CI 检查与就绪度改用 payload 中的 `source_commit` 作为 head SHA，无需额外查询。
- 工蜂对无 commit status 的提交（如已合并 MR）返回 404 时按零检查处理（`state: none`），就绪度显示 `checks-none` 而非误导性的 `checks-missing`。

### Removed

- 移除与当前 UI 不符的重写前截图目录 `docs/screenshots/`；`docs/DETAIL.md` 与 `docs/DETAIL.zh.md` 仍只引用 `docs/preview.svg`。

## [0.1.0] - 2026-12-24

### Added

- 首个 TypeScript（strict）重写版：`src/shared/` 契约与平台元信息、`src/host/domain/` 纯领域逻辑、`src/host/services/` 应用服务、`src/host/platforms/` 适配器、`src/host/routes/` HTTP 路由、`src/host/tools/` 的 `tracker` 工具与 `src/client/` React 客户端。
- 单向分层架构（`routes → services/domain → platforms → fetch`）：工单引擎与 `tracker` 工具同 HTTP 路由共用 `services/platform-actions`，共享校验、写门控（`writeEnabled` + `allowRepos`）、`dryRun`、幂等与审计；客户端只调用 `/api/dsh-tracker/*`。
- 数据驱动的平台元信息 `src/shared/platforms-meta.ts` 统一驱动设置、令牌解析、`allowHosts`、本地 git 远端识别、工单 / flow 校验、工具 schema 与客户端 UI；新增平台只需一条元信息、一个适配器与一条注册行。
- 工蜂（git.woa.com）REST API v3 适配器：默认 `https://git.woa.com/api/v3`、`PRIVATE-TOKEN` 请求头、凭据 `TRACKER_GONGFENG_TOKEN` / 环境变量 `GONGFENG_TOKEN`，支持项目、Issue、里程碑、MR 列表 / 详情 / 创建 / diff / 评论 / 评审 / 合并 / 关闭 / 重开、commit-status CI 检查、就绪度与 MR 评审列表。
- 沿用 DSH bundle 约定：`index.js` 稳定 shim 导出 `dist/host/index.js`，`dist/client/index.js` 由客户端模块加载器注册；`cordis.patch.yml`、`locale/*.json`（meta.title / description / detail）、`icon.svg`、`docs/DETAIL.md`、`docs/preview.svg` 遵循插件规则，`dist/` 为生成物且被 git 忽略；`pnpm run build:check` 检测漂移。
- 本机 git 仪表盘（只读）：分支、未提交改动、ahead/behind、需要注意规则、单仓库置顶 / 分组 / 忽略偏好、分支与 PR / Issue 关联。
- GitHub 与 Gitee 适配器：Issue、里程碑、PR、评审、行内评审评论、CI 检查、就绪度，写操作统一经写治理网关。
- 可选工单引擎（`ticketsEnabled`）与最小 flow：open issue → 工单 → worker 会话 + git worktree → 验收 → 草稿 PR → 结果回帖，从不自动合并。
- 跨仓库只读视图：收件箱、上次查看以来的变化、里程碑进度汇总、周报 / 站会摘要。
- DSH 设置页、运行时 skill 与 `tracker` agent 工具（只读 + 受门控的写 + 工单 action）。
- 校验门禁：`pnpm run check`（`build:check → typecheck → format:check → lint → test`）与 `pnpm run verify`（包元数据 / 导出）。

### Security

- 工蜂适配器不提供跨仓库收件箱 / 周报 / 增量摘要、行内 diff 评论、draft→ready 与合并后删源分支，调用返回 `unsupported`；此版本的真实 GitHub / Gitee / 工蜂请求、真实 DSH 面板走查与所有真实写操作均未验证，仅以 mock-fetch 单测覆盖。
