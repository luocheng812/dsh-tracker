# 架构（dsh-tracker）

当前版本 0.1.3，属于 TypeScript 重写线（0.1.0 是首个版本；0.1.1 修复工蜂多级 group 路径与实读映射；0.1.2 收紧写策略默认并收口导航与验证；0.1.3 补 CI 等待闸与文档规范）。设计目标：用单向分层把平台适配、领域逻辑、应用服务和对外入口（HTTP 路由、`tracker` 工具、工单引擎）分开；路由面、工具 action、配置键和本地状态文件位置与重写前保持一致。

## 1. 技术栈与产物

- 源码：TypeScript（`strict`），ESM，NodeNext，`allowImportingTsExtensions`（源码 import 带 `.ts` 后缀）。
- 构建：`scripts/build.mjs` 用 esbuild 生成两个 bundle：
  - `dist/host/index.js`：ESM，Node ≥ 22，`node:*` 保持外部；
  - `dist/client/index.js`：IIFE，浏览器，`react` 由 DSH 客户端模块表按 `require('react')` 注入。
- `dist/` 与 `node_modules/` 不入库。`index.js` 是稳定导出壳：`export { name, inject, apply, Config } from './dist/host/index.js'`；`Config` 是 native schemastery schema，由 DSH 在激活时校验 profile 配置行。
- Client 使用官方 `ctx.locale` 服务（`src/client/i18n.ts` 只提供 zh/en 字典，`App.ts` 注册 `dshTracker` namespace 并绑定 `t`）；`package.json#dsh.client.inject` 声明 locale / layout / renderer / sidebar / settings 依赖。样式只引用 `--dsw-alias-*` 主题 token。
- `package.json`：`exports` 暴露 `.`、`./client`、locale 与 icon；`dsh.bundle.patch` 指向 `cordis.patch.yml`；`dsh.client` 声明 web 平台立即加载。

```sh
pnpm install
pnpm run build         # esbuild 生成 dist/
pnpm run build:check   # 校验 dist/ 与源码一致
pnpm run typecheck     # tsc --noEmit
pnpm test              # node --test "test/**/*.test.ts"
pnpm run lint / format:check
pnpm run check         # build:check → typecheck → format:check → lint → test
pnpm run verify        # scripts/verify-package.mjs
```

## 2. 目录结构

```
index.js                      稳定导出壳（导出 dist/host/index.js）
cordis.patch.yml              bundle 的插件行（id/name = dsh-tracker）
src/
  shared/                     Host 与 Client 共用、无 Node/DSH 依赖
    contracts.ts              PlatformAdapter、Issue/Pull/Milestone 等类型、Policy、ErrorCode
    platforms-meta.ts         平台 id/label/host/defaultApiBase/tokenRef/envName/allowedApiHosts/nestedGroups
    project-path.ts           项目路径校验（按平台是否支持多级 group）
  host/
    index.ts                  Host 入口：路由、tracker 工具、runtime skill、工单轮询与泵
    domain/                   纯领域逻辑，不做 I/O
      attention.ts  digest.ts  flows.ts  inbox.ts  links.ts
      milestone-summary.ts  readiness.ts  ticket-policy.ts
    services/                 应用服务（I/O、状态、编排）
      config.ts  policy.ts  governance.ts  writegateway.ts  platform-actions.ts  project.ts
      settings.ts  skill.ts  localgit.ts  localprefs.ts  lastseen.ts  ticket-runner.ts (execution helpers)
      ticket-store.ts  tickets.ts  flow-start.ts
    platforms/                平台适配器
      errors.ts  shared.ts  http.ts  registry.ts
      github.ts  gitee.ts  gongfeng.ts
    routes/                   HTTP 路由（参数解析 → services/适配器 → JSON）
      context.ts  remote.ts  local.ts  settings.ts  tickets.ts  flow.ts  index.ts
    tools/                    tracker 工具（参数映射 → services）
      index.ts  read.ts  write.ts  toolwrite.ts  tickets.ts
  client/                     浏览器端（React + TypeScript）
    index.ts  App.ts  settings.ts  api.ts  i18n.ts (locale plumbing)  i18n.zh.ts / i18n.en.ts (dictionaries)  styles.ts  h.ts  types.ts
    components/common.ts
    views/                   LocalView  TicketsView  IssuesView  MilestonesView  PullsView  InboxView
                             ChangesStrip  MilestoneProgressView  WeeklyDigestView  LocalPrefControls
test/
  platforms/                 github / gitee / gongfeng 适配器 mock 测试
  domains/                   纯领域测试
  server/                    api / routes / tools / settings / package 测试
  tickets/  flows/           工单引擎与 flow
  client/                    jsdom + 真实 React 挂载客户端 bundle
scripts/
  build.mjs                  esbuild 构建与 --check
  verify-package.mjs         包与元数据静态检查
docs/                        API.md  ARCHITECTURE.md  ITERATION.md  VERIFICATION.md  DETAIL*.md  preview.svg
```

## 3. 依赖方向

```
DSH Host ──▶ src/host/index.ts
               ├─▶ routes/* ──▶ services/* / domain/* ──▶ platforms/* ──▶ fetch
               ├─▶ tools/*  ──▶ services/* ──▶ platforms/*
               └─▶ services/tickets.ts（后台轮询 / worker 泵；写操作走 platform-actions）
DSH Client ──▶ dist/client/index.js ──fetch──▶ /api/dsh-tracker/*
```

- `shared/*` 不依赖 Node/DSH，也不 import host/client。
- `domain/*` 不 import services、routes、tools、platforms；只依赖 `shared/*` 类型与平台元信息。`flows.ts` 对工单使用本地结构类型 `TicketLike`，不 import services。
- `services/*` 不 import routes/tools。远程写统一在 `services/platform-actions.ts`，由 HTTP 路由、`tracker` 工具和工单引擎共用；校验、写门控、`dryRun`、幂等与审计只有一份实现。
- `routes/*` 只解析参数、调用 services 或适配器并包装 JSON；`tools/*` 只映射参数并调用 services。
- `platforms/*` 依赖 `shared/*`、自身 helpers 与 `domain/readiness`（纯函数）；不反向依赖 services、routes、tools。映射辅助函数处理展示用 URL 与 API 用编码路径的差异。

## 4. 平台契约

`src/shared/contracts.ts` 的 `PlatformAdapter` 是唯一平台接口；`registry.ts` 的 `CAPABILITY_MATRIX` 从各适配器的 `CAPABILITIES` 派生，`/status` 返回它，客户端与服务层按能力而不是平台名决定行为。

- 账号 / 项目：`verifyAuth`、`listProjects`、`getProject`
- Issue：`listIssues`、`getIssue`、`createIssue`、`updateIssue`、`commentOnIssue`、`listIssueComments`
- Milestone：`listMilestones`、`createMilestone`、`updateMilestone`、`deleteMilestone`
- PR / MR：`listPulls`、`getPull`、`createPull`、`getPullDiff`、`getPullChecks`、`getPullReadiness`、`listReviewComments`、`createReviewComment`、`commentOnPull`、`listPullComments`、`submitReview`、`mergePull`、`closePull`、`reopenPull`

可选能力（由 `CAPABILITIES` 与可选方法声明）：`searchIssues`、`listInbox`、`listReviews`、`markPullReady`、`markTestPassed`。`reviewVerdicts` 声明支持的评审结论；`milestones.dueRequired` 声明截止日期是否必填。

统一编号约定：`number` 是项目内展示编号（Issue `#N`、PR `!N`）；`id` 是平台全局标识（默认同 number）。工蜂返回 `number = iid`、`id = 全局 id`，需要全局 id 的接口由适配器按项目解析并缓存。新增平台：在 `platforms-meta.ts` 加元信息 → 实现适配器并导出 `CAPABILITIES` → 在 `registry.ts` 注册 → 其余校验与 UI 自动生效。

## 5. 分层与模块职责

| 领域 | domain | services | routes | tools |
| --- | --- | --- | --- | --- |
| 远端平台 | readiness、inbox、digest、milestone-summary | platform-actions、project、policy、config | remote.ts | read.ts（读）、write.ts（写） |
| 本地 git | attention、links | localgit、localprefs | local.ts | read.ts（local / local_repo） |
| 设置与治理 | — | settings、governance、writegateway、skill | settings.ts | — |
| 工单与 flow | ticket-policy、flows、execution | tickets、ticket-runner、ticket-store、flow-start、router、planner、session-message、execution-context、remote-command、anydev-link、caller、state-lease、pr-reflow、inbox、notify、health | tickets.ts、flow.ts | tickets.ts |
| 跨仓库只读 | inbox、digest、milestone-summary | lastseen | remote.ts | read.ts |

路由共 61 条：remote 33 + local 4 + tickets 21 + flow 2 + settings 1；工单引擎新增 `execution`（local/anydev 执行位置；anydev 远端 worktree/verify/commit/push 不回退本地）、`ticket_message` 运行中 steer、Router 收件箱与 `waiting_input`/`ticket_help`/`ticket_answer`、并行 `ticketMaxConcurrent`、`ticket_plan` 规划与 `dependsOn`（手动 `ticket_run` 未满足依赖需 `force: true`）、`ticket_sessions_archive` 会话归档、调用者身份限制（`services/caller.ts`）。`ticket_create` / `flow_start` 支持可选 `baseRef`（worktree 起始 ref，`safeBaseRef` 校验）；`ticketWaitForChecks` 开启后经 `ticket-runner.ts` 的 `waitForTicketChecks` 复用适配器只读 checks 能力轮询 draft PR，结果写入工单 `checks` 并派生 flow 的 `checks-waiting` / `checks-failed` 阶段，永不自动合并；完整列表见 [API.md](./API.md)。写操作统一经 `services/writegateway`：`writeEnabled` + `allowRepos` 门控、`dryRun`、幂等键（包含 target 作用域）、审计。工单写路由额外要求 `ticketsEnabled`；`ticket/cancel` 不受写门控；本地状态写（`changes/mark`、`local/prefs` POST）不触网，也不占远端写门控。

`tracker` 工具共有 51 个 action：读 17 个、写 13 个、工单 / flow 20 个，另加本地游标 `changes_mark`。工具的 `platform` enum 与校验从 `PLATFORM_IDS` 生成；写 action 调用 `services/platform-actions`，`flow_start` 调用 `services/flow-start`，不经过 HTTP 层。

## 6. 平台适配器差异

| 能力 | GitHub | Gitee | 工蜂 |
| --- | --- | --- | --- |
| API 基地址 / 鉴权 | `https://api.github.com`；`Authorization: Bearer` | `https://gitee.com/api/v5`；token 参数 | `https://git.woa.com/api/v3`；`PRIVATE-TOKEN` |
| 项目路径 | `owner/repo` | `owner/repo` | `group/.../repo`（最多 20 段、≤ 500 字符） |
| Issue 列表查询 | Search API（`searchIssues`） | issues 接口 `q` | issues 接口 `search` |
| 评审结论 | approve / request_changes / comment | force | approve / request_changes / deny / comment |
| 已提交评审列表 | ✅ | — | ✅ |
| 行内评审评论 | ✅（`line` + `side`） | ✅（`position`） | — |
| draft → ready | ✅（GraphQL） | — | — |
| 新建 PR/MR 的 draft 标志 | ✅ | ✅ | —（创建请求不传） |
| 跨仓库 inbox / digest / changes | `listInbox` + Search | — | — |
| CI checks 来源 | check-runs + commit statuses | commit checks（需已上报） | commit status |
| 合并方法 | merge / squash / rebase | merge / squash / rebase | 仅 merge |
| 合并后删源分支 | 成功后单独 DELETE，失败给 warning | 随合并请求传 `prune_source_branch`，`branchDeleted: null` | 当前 API 不删，返回 warning |
| diff 限制 | 平台返回内容 | files 接口一次取回，满 100 条标 `truncated` | changes 的 files 重建 |

### 工蜂要点

- 鉴权默认 tokenRef `TRACKER_GONGFENG_TOKEN`、环境变量回退 `GONGFENG_TOKEN`；内置允许 API 主机为 `git.woa.com`、`git.code.tencent.com`。
- 项目路径在 API 中使用 URL 编码（`group%2Frepo`）；实体 `projectId` 也保留该编码形式，展示链接用可读路径。
- MR head SHA 从 `source_commit` 读取；commit 没有 CI 数据时上游返回 404，适配器映射为 `state: 'none'`、0 项检查，readiness 给出 `checks-none` 而不是 `checks-missing`。
- 合并要求 `expectedHeadSha`，缺失或变化返回 `conflict`；不支持 `squash` / `rebase`；不删源分支。

## 7. 本地状态与写入治理

`stateDir` 优先级：`ctx.__stateDir`（测试）→ 配置 `stateDir` → `TRACKER_STATE_DIR` → `$LOCALAPPDATA/dsh-tracker`（Windows）或 `~/.dsh-tracker`。目录内文件：

| 文件 | 用途 |
| --- | --- |
| `audit.jsonl` | 追加式审计日志 |
| `idempotency.json` | 写操作幂等缓存（24 小时 TTL，含 target 作用域） |
| `lastSeen.json` | 「上次查看以来」的每平台游标 |
| `localPrefs.json` | 本地仓库置顶 / 分组 / 忽略偏好 |
| `tickets.json` | 工单队列、状态与历史 |
| `worktrees/<ticketId>` | 工单的 git worktree（其中分支 `ticket/<ticketId>`） |

写网关 `services/writegateway` 的流程：检查 `writeEnabled`、`allowRepos` → 若 `dryRun` 则记 `dry_run` 审计并返回计划 → 执行上游写 → 记 `ok` 或 `error` 审计；失败不写幂等缓存。工单引擎、HTTP 路由、`tracker` 工具都调用同一批 platform action 函数。

## 8. DSH 集成方式

- Host `apply(ctx, config)`：`installRoutes` 注册全部路由到 `connection.fetch`；通过 `ctx.inject(['tools'])` 注册 `tracker`；通过 `ctx.inject(['skills'])` 注册运行时 skill。
- 配置启用工单时安装两个定时器：60 秒轮询触发（`ticketsEnabled && ticketRepos`），15 秒队列泵（`ticketsEnabled`）；`unref()` 且随 effect 清理。
- 客户端以 `__ModuleLoader__.load` 注册模块，只调用本插件的 `/api/dsh-tracker/*`。
- `docs/DETAIL.md` / `docs/DETAIL.zh.md` 必须恰好一行图片并引用 `docs/preview.svg`；`scripts/verify-package.mjs` 校验；使用说明放在 README 与 locale `meta.description`。

## 9. 安全边界

- 路由使用 DSH owner 认证通道；写路由拒绝 `Sec-Fetch-Site: cross-site`。
- 项目与编号校验见 [API.md](./API.md) 及 `src/shared/project-path.ts`、`src/host/services/project.ts`。多级路径只在 `PLATFORM_META[*].nestedGroups` 为 true 的平台开放。
- 令牌只从 DSH 凭据库、环境变量、GitHub `gh auth token` 解析；不写日志 / 界面；错误通过 `redact()` 脱敏。
- GET 最多重试 2 次，单次 20 秒超时；写操作不重试。GitHub 403 限流按 `rate_limited` 分类。
- 工单 worker 会话固定 `workspace-write` 沙箱；mention 工单默认需显式人工批准；worker prompt 把 issue / 评论当不可信内容。

## 10. 限制与验证状态

当前限制、测试数与未验证项统一见 [VERIFICATION.md](./VERIFICATION.md)。文档索引以 [README](../README.md) 的「文档导航」为准。