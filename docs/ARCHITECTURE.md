# 架构（dsh-tracker）

本版本（0.1.1）属于 TypeScript 重写线（首个版本 0.1.0，0.1.1 修复工蜂多级 group 路径与实读映射）：源码按 **shared → domain → services → platforms → routes/tools** 分层，数据驱动的平台元信息，接入工蜂（git.woa.com）。路由面（47 条）、tracker 工具 action 集合、配置键与本地状态文件路径保持与重写前一致。

## 1. 技术栈与产物

- 源码：TypeScript（`strict`），ESM，NodeNext，`allowImportingTsExtensions`（源码 import 使用 `.ts` 后缀）。
- 构建：`scripts/build.mjs` 用 esbuild 产出两个自包含 bundle：
  - `dist/host/index.js`：ESM，Node ≥ 22，`node:*` 保持外部；
  - `dist/client/index.js`：IIFE，浏览器，`react` 由 DSH 客户端模块表按 `require('react')` 注入。
- `dist/` 与 `node_modules/` 不入库；`index.js` 只是稳定导出壳：`export { name, inject, apply } from './dist/host/index.js'`。
- `package.json` 的 `exports`：`.` → `index.js`，`./client` → `dist/client/index.js`，locale/icon 走静态资源。`dsh.bundle.patch` 指向 `cordis.patch.yml`，`dsh.client` 声明 web 平台立即加载。

构建 / 校验命令：

```sh
pnpm install
pnpm run build         # tsc 不产出源码，仅 typecheck；esbuild 生成 dist/
pnpm run typecheck     # tsc --noEmit
pnpm test              # node --test "test/**/*.test.ts"（Node 24 直接运行 TS）
pnpm run lint / format:check
pnpm run check         # build:check → typecheck → format:check → lint → test
pnpm run verify        # scripts/verify-package.mjs 静态检查
```

## 2. 目录结构

```
index.js                      DSH bundle 入口壳（导出 dist/host）
cordis.patch.yml              bundle 的插件行：id/name = dsh-tracker
src/
  shared/                     零 Node/DSH 依赖，Host 与 Client 共用
    contracts.ts              领域契约（类型）：PlatformAdapter、Issue/Pull/Milestone/...、Policy、ErrorCode
    platforms-meta.ts         平台元信息（id/label/host/defaultApiBase/tokenRef/envName/allowedApiHosts）
  host/
    index.ts                  Host 入口：installRoutes、tracker 工具、runtime skill、工单定时器
    domain/                   纯领域逻辑（无 I/O、无 DSH、仅类型级依赖）
      attention.ts  digest.ts  flows.ts  inbox.ts  links.ts  milestone-summary.ts  readiness.ts  ticket-policy.ts
    services/                 应用服务（I/O、配置、状态、编排）
      config.ts  policy.ts  governance.ts  writegateway.ts  platform-actions.ts  project.ts
      settings.ts  skill.ts  governance.ts  policy.ts  config.ts  localgit.ts  localprefs.ts  lastseen.ts
      ticket-store.ts  tickets.ts  flow-start.ts  writegateway.ts
    platforms/                平台适配层
      errors.ts  shared.ts  http.ts  registry.ts
      github.ts  gitee.ts  gongfeng.ts
    routes/                   HTTP 路由（薄层：解析参数 → services/适配器 → JSON）
      context.ts  remote.ts  local.ts  settings.ts  tickets.ts  flow.ts  index.ts
    tools/                    模型工具 tracker（薄层：参数映射 → services）
      index.ts  read.ts  write.ts  toolwrite.ts  tickets.ts
  client/                     浏览器端（React + TypeScript）
    index.ts                  DSH client 模块注册（__ModuleLoader__.load）
    App.ts  settings.ts  api.ts  i18n.ts  styles.ts  h.ts  types.ts
    components/common.ts     通用组件（Icon/Glyph/Empty/Badge/Segmented/Pager/Comments…）
    views/                   LocalView  TicketsView  IssuesView  MilestonesView  PullsView  InboxView  ChangesStrip  MilestoneProgressView  WeeklyDigestView  LocalPrefControls
test/
  platforms/                 github / gitee / gongfeng 适配器 mock 测试
  domains/                   纯领域与相关路由测试
  server/                    api / routes / tools / settings / package 测试
  tickets/  flows/           工单引擎与 flow
  client/                    jsdom + 真实 React 挂载 dist/client/index.js（harness.ts、jsdom.d.ts）
scripts/
  build.mjs                  esbuild 构建与 --check
  verify-package.mjs         包与元数据静态检查
docs/
  ARCHITECTURE.md  ITERATION.md  DETAIL*.md  preview.svg  screenshots/
```

## 3. 依赖方向（单向）

```
DSH Host ──▶ src/host/index.ts
               ├─▶ routes/*  ──▶ services/* 或 domain/*（读写） ──▶ platforms/* ──▶ http/fetch
               ├─▶ tools/*   ──▶ services/*（读写共用 platform-actions / flow-start） ──▶ platforms/*
               └─▶ services/tickets.ts（后台定时器 / worker；写操作走 platform-actions）
DSH Client ──▶ dist/client/index.js ──fetch──▶ /api/dsh-tracker/* (routes)
```

- `src/shared/*` 不依赖 Node/DSH，Host 与 Client 都只读它们。
- `host/domain/*` 不 import services、routes、tools、platforms；只依赖 `shared/*` 类型与平台元信息（flows 对 ticket 仅做结构类型，不 import services）。
- `host/services/*` 不 import routes/tools；写操作统一在 `services/platform-actions.ts`，HTTP 路由、tracker 工具与工单引擎调用同一批函数，校验 / 写门控 / dryRun / 幂等 / 审计只有一份实现。
- `host/routes/*` 只解析参数并调用 services/适配器，再包装 JSON；不实现业务。
- `host/tools/*` 只做工具参数映射并调用 services；不再伪造 HTTP Request。
- `host/platforms/*` 只依赖 `shared/*`、自身 helpers 与 `domain/readiness`（纯函数）；不反向依赖 services/routes/tools。

## 4. 平台契约

`src/shared/contracts.ts` 的 `PlatformAdapter` 是唯一平台接口；`registry.ts` 从各适配器的 `CAPABILITIES` 派生 `CAPABILITY_MATRIX`，`/status` 返回它，客户端按能力而不是平台名决定 UI。

必选方法：

- 账号/项目：`verifyAuth`、`listProjects`、`getProject`
- Issue：`listIssues`、`getIssue`、`createIssue`、`updateIssue`、`commentOnIssue`、`listIssueComments`
- Milestone：`listMilestones`、`createMilestone`、`updateMilestone`、`deleteMilestone`
- Pull/MR：`listPulls`、`getPull`、`createPull`、`getPullDiff`、`getPullChecks`、`getPullReadiness`、`listReviewComments`、`createReviewComment`、`commentOnPull`、`listPullComments`、`submitReview`、`mergePull`、`closePull`、`reopenPull`

可选能力（按 `CAPABILITIES` 与可选方法是否存在声明）：`searchIssues`、`listInbox`、`listReviews`、`markPullReady`、`markTestPassed`。`CAPABILITIES.reviewVerdicts` 声明平台支持的评审结论；`CAPABILITIES.milestones.dueRequired` 声明里程碑截止日期是否必填。

统一数据模型：Issue/Pull 有 `number`（项目内展示编号 #N / !N）与 `id`（平台全局标识，默认等于 number）。工蜂适配器返回 `number = iid`、`id = 全局 id`；需要全局 id 的端点由适配器内部解析。

新增平台清单：`src/shared/platforms-meta.ts` 加元信息 → `src/host/platforms/<id>.ts` 实现适配器并导出 `CAPABILITIES` → `registry.ts` 的 `FACTORIES` 与 `CAPABILITY_MATRIX` 注册 → 客户端与工单/flow 校验自动生效。

## 5. 分层与路由分组

| 领域 | domain | services | routes | tools |
|---|---|---|---|---|
| 平台远端 | readiness、inbox、digest、milestone-summary | platform-actions、policy、config、project | routes/remote.ts | tools/read.ts（读）、tools/write.ts（写） |
| 本地 git | attention、links | localgit、localprefs | routes/local.ts | tools/read.ts（local/local_repo） |
| 设置/治理 | — | settings、governance、writegateway、skill | routes/settings.ts | — |
| 工单引擎 | ticket-policy、flows | tickets、ticket-store、flow-start | routes/tickets.ts、routes/flow.ts | tools/tickets.ts |
| 跨仓库只读视图 | inbox、digest、milestone-summary | lastseen | routes/remote.ts | tools/read.ts |

路由共 47 条（remote 38 + ticket 7 + flow 2），前缀 `/api/dsh-tracker`，全部注册在 DSH `connection.fetch` 的 owner 认证通道上。写操作统一经 `services/writegateway`：`writeEnabled` + `allowRepos` 门控、`dryRun`、幂等键（含 target 作用域）、审计 `audit.jsonl`。工单路由还要求 `ticketsEnabled`；`ticket/cancel` 不受写门控。本地状态写（`changes/mark`、`local/prefs`）不触网、不占远程写门控。

tracker 工具的 action 集合：读 17 个 + 写 13 个 + 工单/flow 9 个 + `changes_mark`。工具 schema 的 platform enum 与校验从 `PLATFORM_IDS` 生成。工具写 action 调用 `services/platform-actions`，`flow_start` 调用 `services/flow-start`，票务/工单读走对应 service；不再经过 HTTP 层。

## 6. 工蜂（Gongfeng / git.woa.com）适配器

- API base 默认 `https://git.woa.com/api/v3`（可在设置页配 `gongfeng.apiBase`；内置 host 白名单含 `git.woa.com`、`git.code.tencent.com`）。
- 鉴权：header `PRIVATE-TOKEN: <token>`；token 默认引用 `TRACKER_GONGFENG_TOKEN`，环境变量回退 `GONGFENG_TOKEN`；`redact()` 同时清洗 `private_token` 与 `PRIVATE-TOKEN`。
- 能力：项目列表/详情；Issue 列表/详情/创建/更新/评论/评论列表；里程碑列表/创建/更新/删除；MR 列表/详情/创建/diff/评论/评论列表/评审/合并/关闭/重开/CI checks/readiness/已提交评审列表。**不支持**：跨仓库搜索/收件箱（`inbox`、`digest`、`changes` 标记 unsupported）、行内 diff 评论、draft→ready、合并后删源分支。
- 编号：`number` 用项目内 `iid`（与网页 URL 一致）；调用要求全局 id 的端点时，适配器按项目 path 缓存 id 并解析（issue/MR）。
- 关键端点（第三方整理的官方 v3 文档镜像，未在真实账号验证）：
  - 用户：`GET /user`；项目：`GET /projects?page&per_page&search`，`GET /projects/:id`（`:id` 接受 URL 编码的 `namespace/path`）。
  - Issue：`GET/POST /projects/:id/issues`，`GET/PUT /projects/:id/issues/:issue_id`（全局 id）；`POST/GET /projects/:id/issues/:issue_id/notes`。
  - MR：`GET/POST /projects/:id/merge_requests`，`GET/PUT /projects/:id/merge_request/:mr_id`（复数列表 vs 单数详情），`/changes`、`/commits`、`/comments`、`PUT .../merge`、`GET .../review`、`PUT .../reviewer/summary`。
  - 里程碑：`GET/POST /projects/:id/milestones`，`PUT/DELETE /projects/:id/milestones/:milestone_id`。
  - CI：`GET /projects/:id/commits/:ref/status`（`{state, statuses[]}`）。
  - 评审：`reviewer_event` 取值 `approve|require_change|deny|comment`，由 `CAPABILITIES.reviewVerdicts` 声明。
- 本地 git：`services/localgit` 的 remote 识别从 `PLATFORM_META` 派生，支持 `git@git.woa.com:owner/repo.git`、`https://git.woa.com/owner/repo.git` 等；`splitProject` 的 host 也来自元信息。
- 未验证：真实 git.woa.com token 的认证读与全部写操作只做了 mock fetch 单测；内部实例若与第三方文档有差异，以真实冒烟结果修正。

## 7. 安全边界

- 所有路由接受 DSH owner 登录态；写路由拒绝 `Sec-Fetch-Site: cross-site`。
- `project` 接受 `owner/repo`；工蜂允许 `group/subgroup/repo` 多级路径（`PLATFORM_META[*].nestedGroups`，最多 20 段、总长 ≤ 500，规则在 `src/shared/project-path.ts`，Host 与 Client 共用）；每段仅限 Unicode 字母数字与 `_ . -`，拒 `.`/`..`、反斜杠、`?`、`#`、空白、`%` 等。`number` 只接受字母数字 `_-`，长度受限；`state` 仅 open/closed/all；`page`/`limit` 整数且限范围。`allowRepos` 与 `ticketRepos` 使用同一套路径规则（不带 platform 前缀的条目默认按 GitHub 校验；`ticketRepos` 的 `gongfeng:` 前缀按工蜂规则）。
- 令牌只来自 DSH 凭据库、环境变量（或 GitHub 的 `gh auth token`）；不写日志/界面；错误文本经 `redact()` 清洗 `access_token`/`private_token`/token/Bearer/长十六进制串。
- 写操作不重试；GET 最多重试 2 次（429/5xx/网络）。20s 超时。
- 工单 worker 会话钉在 `workspace-write` 沙箱；mention 工单默认 `requiresApproval`，显式 `ticket_run` 才运行；worker prompt 把 issue/评论原文当不可信数据。
- 客户端只请求自己 `/api/dsh-tracker/*` 路由，不读其他插件 DOM，不注入外部脚本，不写 localStorage。

## 8. 与重写前版本的行为兼容

- 配置键不变（`writeEnabled`、`agentWrites`、`allowRepos`、`dryRun`、`allowHosts`、`localRoots`、`ticket*`、`github`、`gitee`），另有 `gongfeng`。
- stateDir 文件不变：`audit.jsonl`、`idempotency.json`、`lastSeen.json`、`localPrefs.json`、`tickets.json`；ticket 平台校验覆盖 `PLATFORM_IDS`。
- `/api/dsh-tracker/*` 路径、方法与响应结构不变；`/status` 带 `platforms` 与 `capabilities.gongfeng`；`/settings` 的 `values`/`tokens`/`defaults` 带 `gongfeng` 与 `platforms` 数组。
- 工具 action 与响应文本保持兼容；名称仍为 `tracker`，skill 仍为 `tracker`。

## 9. 已知限制 / 未验证

- 工蜂真实环境：已用已配置的凭据做过只读冒烟（`/status`、项目列表/搜索、多级 group 的 issue/MR 列表与详情、MR diff、comments、review、CI status、review comments 的 unsupported 路径）；写操作仍未做真实调用，只有 mock 单测。真机发现并修复了两处映射问题：链接里出现 URL-encoded `%2F` 路径；无 CI 状态的 commit 返回 404 `commit check data not found` 被误报为 `checks-missing`。
- GitHub/Gitee 真实环境：本次重写只做了 mock 单测；Gitee 之前也仅 mock 单测。
- `docs/screenshots` 来自重写前的界面，未含工蜂设置行，未重新生成。
