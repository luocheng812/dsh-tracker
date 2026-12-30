# HTTP API 参考

所有路由都注册在 DSH `connection.fetch` 的 owner 认证通道下，前缀 `/api/dsh-tracker`。响应格式为：

```json
{ "ok": true, "value": {} }
```

或

```json
{ "ok": false, "error": { "code": "invalid", "message": "..." } }
```

响应带 `cache-control: no-store`。写路由拒绝 `Sec-Fetch-Site: cross-site`。错误码包括 `invalid`（400）、`unauthorized`（401）、`forbidden`（403）、`not_found`（404）、`conflict`（409）、`unsupported`（400）、`rate_limited`（429）、`unavailable`（502/500）。

`platform` 为 `github`、`gitee` 或 `gongfeng`。`project` 通常为 `owner/repo`；工蜂允许 `group/subgroup/repo` 多级路径（最多 20 段、总长 ≤ 500）。所有分页参数的 `limit` 范围为 1–100，`page` ≥ 1；细节见各节。

## 目录

- [状态与治理](#状态与治理)
- [项目与远端只读](#项目与远端只读)
- [Issue 与 Milestone](#issue-与-milestone)
- [Pull Request / MR](#pull-request--mr)
- [跨仓库视图](#跨仓库视图)
- [本地 git](#本地-git)
- [设置](#设置)
- [工单与 flow](#工单与-flow)

## 状态与治理

| 方法 | 路径 | 参数 / body | 返回 | 写？ |
| --- | --- | --- | --- | --- |
| GET | `/status` | — | 账号连接状态、`policy`、`capabilities`、`problems` | 否 |
| GET | `/audit` | `limit` 1–1000，默认 200 | 最近审计日志 | 否 |

`/status` 的 `policy` 包含 `writeEnabled`、`agentWrites`、`dryRun`、`allowRepos`、`allowHosts`。`capabilities` 由各适配器的 `CAPABILITIES` 派生。

## 项目与远端只读

| 方法 | 路径 | 参数 | 说明 |
| --- | --- | --- | --- |
| GET | `/projects` | 可选 `platform`、`q`、`page`、`limit`（1–100，默认 60） | 可见仓库；单平台失败进 `failures[]`，不遮挡其他平台；返回 `items`、`failures`、`page.nextPage` |
| GET | `/issues` | `platform`、`project`，可选 `state`（open/closed/all，默认 open）、`labels`、`milestone`、`assignee`、`q`、`page`、`limit`（默认 30） | Issue 列表及 `page` |
| GET | `/issue` | `platform`、`project`、`number` | Issue 详情 |
| GET | `/issue/comments` | `platform`、`project`、`number`，可选 `page`、`limit` | Issue 评论列表 |
| GET | `/milestones` | `platform`、`project`，可选 `state` | 里程碑列表，返回 `{ items }` |
| GET | `/pulls` | `platform`、`project`，可选 `state`、`page`、`limit`（默认 30） | PR / MR 列表及 `page` |
| GET | `/pull` | `platform`、`project`、`number` | PR / MR 详情 |
| GET | `/pull/diff` | `platform`、`project`、`number` | `{ patch, baseSha, headSha, truncated? }` |
| GET | `/pull/comments` | `platform`、`project`、`number`，可选 `page`、`limit` | 对话评论列表 |
| GET | `/pull/checks` | `platform`、`project`、`number` | CI 检查：`sha`、`state`、`checks`、`requiredKnown`、`required`、`missing`、`satisfied`、`stale` |
| GET | `/pull/reviews` | `platform`、`project`、`number`，可选 `page`、`limit` | 已提交评审列表（GitHub、工蜂；Gitee `unsupported`） |
| GET | `/pull/readiness` | `platform`、`project`、`number` | 只读合并就绪度：`ready`、`uncertain`、`blockers`、`warnings`、`checks`、`reviews` 等 |
| GET | `/pull/review-comments` | `platform`、`project`、`number`，可选 `page`、`limit` | 行内评审评论（GitHub、Gitee） |

`number` 只允许 `[A-Za-z0-9][A-Za-z0-9_-]{0,63}`；`state` 只允许 open/closed/all。检查状态 `state: none` 不等于通过。

## Issue 与 Milestone

写操作经统一写网关；可带 `dryRun: true` 与 `idempotencyKey`。

| 方法 | 路径 | body | 说明 |
| --- | --- | --- | --- |
| POST | `/issue/create` | `platform`、`project`、`title`；可选 `body`、`labels`、`assignee`、`milestone` | 新建 Issue |
| POST | `/issue/update` | 上述定位字段 + `number`、`patch`（title/body/state/labels/assignee/milestone） | 修改 Issue |
| POST | `/issue/comment` | `platform`、`project`、`number`、`body` | 发表 Issue 评论 |
| POST | `/milestone/create` | `platform`、`project`、`title`；可选 `description`、`dueOn`、`state` | 新建里程碑（Gitee 截止日期必填） |
| POST | `/milestone/update` | `platform`、`project`、`number`、`patch`（title/description/dueOn/state） | 修改里程碑 |
| POST | `/milestone/delete` | `platform`、`project`、`number` | 删除里程碑 |

## Pull Request / MR

| 方法 | 路径 | body | 说明 |
| --- | --- | --- | --- |
| POST | `/pull/create` | `platform`、`project`、`title`、`head`、`base`；可选 `body`、`draft` | 新建 PR / MR；工蜂创建不支持 draft 标志 |
| POST | `/pull/comment` | `platform`、`project`、`number`、`body` | 发表对话评论 |
| POST | `/pull/review-comment` | `platform`、`project`、`number`、`path`、`body`，以及 `line`（GitHub，新文件行号）或 `position`（Gitee，diff 位置）；可选 `side`、`commitId` | 行内评审评论；工蜂不支持 |
| POST | `/pull/review` | `platform`、`project`、`number`、`verdict`；可选 `body`、`force` | 评审：GitHub `approve` / `request_changes` / `comment`；Gitee `force`；工蜂 `approve` / `request_changes` / `deny` / `comment` |
| POST | `/pull/merge` | `platform`、`project`、`number`、`expectedHeadSha`；可选 `method`、`deleteBranch`、`closeRelatedIssue` | 合并；校验 head SHA；工蜂只支持 `method: "merge"` |
| POST | `/pull/close` | `platform`、`project`、`number`；可选 `reopen: true` | 关闭或重新打开 |
| POST | `/pull/ready` | `platform`、`project`、`number` | GitHub 将 draft PR 标为可评审；Gitee / 工蜂不支持 |

写操作的通用规则：

- `writeEnabled` 必须为 `true`；`allowRepos` 非空时目标 `project` 必须在白名单中，否则 403 `forbidden`，不调用上游写接口。
- 合并前重新读取 PR / MR 并校验 head SHA；缺失或已变化返回 409 `conflict`，不尝试合并。
- `dryRun: true` 只返回 `{ dryRun: true, executed: false, plan }` 并记审计 `dry_run`。
- `idempotencyKey` 成功后在 24 小时内以同一 action/platform/project/number/key 重放第一次结果。
- 写操作不自动重试。

## 跨仓库视图

| 方法 | 路径 | 参数 | 说明 |
| --- | --- | --- | --- |
| GET | `/inbox` | 可选 `limit`（1–100，默认 20） | 跨仓库只读收件箱：`buckets`（assigned / reviewRequested / ciFailing）、`counts`、`errors[]`；目前仅 GitHub，其他平台 `unsupported` |
| GET | `/changes` | 可选 `limit`（默认 20） | 上次查看后的增量；无基线返回 `firstRun: true` 且不调用上游；仅 GitHub |
| POST | `/changes/mark` | 可选 `platform`（默认 github） | 写本地 `lastSeen.json` 游标；本地状态写，不触网、不受远端写门控 |
| GET | `/milestones/summary` | 可选 `state`（open/closed/all，默认 all） | 跨仓库里程碑进度；行含 `percent`、`overdue`、`openIssues`、`closedIssues`；失败进 `errors[]` |
| GET | `/digest` | 可选 `days`（1–30，默认 7） | 周报 / 站会摘要，返回 `markdown`；仅 GitHub Search 数据源 |

`/changes/mark` 是本地状态写，不需要 `writeEnabled`。`/digest`、`/inbox`、`/changes` 在 Gitee 与工蜂上会包含 `unsupported` 错误项，不伪造数据。

## 本地 git

| 方法 | 路径 | 参数 / body | 说明 |
| --- | --- | --- | --- |
| GET | `/local` | 可选 `refresh=1` | 扫描本地仓库并返回 attention 计算结果 |
| GET | `/local/repo` | `dir` | 单仓库详情：变更、未推送提交、最近提交、分支、远端；`dir` 不在扫描范围返回 404 |
| GET | `/local/prefs` | — | 本地偏好 `{ repos: { \"<dir>\": { pinned, group, ignored } } }` |
| POST | `/local/prefs` | `dir` + `pinned?` / `group?` / `ignored?` | 更新单仓库偏好；只写本地 `localPrefs.json`，未知 `dir` 404，类型错误 400 |
| GET | `/local/links` | `dir` | 按需查当前分支相关 PR 与候选 Issue；只读，返回 `pulls`、`issues`、`candidateIssueNumbers`、`errors[]` |

`/local/prefs` 的 POST 是本地状态写，不受远端写门控。`/local/links` 会按需访问当前分支所在平台的远端。

## 设置

| 方法 | 路径 | 参数 / body | 说明 |
| --- | --- | --- | --- |
| GET | `/settings` | — | 当前策略、`values`、令牌状态（不回显令牌）、`defaults`、`platforms`、`writable` |
| POST | `/settings` | 可写策略字段、`localRoots`、工单配置、平台配置、`tokens` / `clearTokens` | 通过 DSH `configEditor.edit()` 写回 profile 并热重载；令牌写入 DSH 凭据库；记 `settings.update` 审计 |

`allowRepos`、`ticketRepos` 接受合法多段路径（工蜂）；不安全的路径段返回 400 `invalid`。`stateDir` 不在设置页的可写字段内。

工单引擎设置键：`ticketsEnabled`、`ticketAutoRun`、`ticketAutoPr`、`ticketWaitForChecks`、`ticketChecksTimeoutSec`、`ticketChecksIntervalSec`、`ticketVerifyCommand`、`ticketVerifyTimeoutSec`、`ticketCleanup`、`ticketArchiveSession`、`ticketLabels`、`ticketMentions`、`ticketRepos`、`ticketPreset`、`ticketTimeoutSec`、`ticketMaxConcurrent`、`ticketRepoMaxConcurrent`、`ticketRouterEnabled`、`ticketRouterSessionId`、`ticketRouterCwd`、`ticketRouterPreset`、`ticketLeadSessionId`、`ticketHelpTimeoutSec`、`ticketHelpTimeoutAction`、`ticketWorkerPreset`、`ticketPlannerPreset`、`ticketAutoRework`、`ticketMaxReworkRounds`、`ticketAutoReady`、`ticketOrchestratorSessionId`、`ticketRebaseBeforeRun`、`ticketResumeOnRestart`。

## 工单与 flow

| 方法 | 路径 | 参数 / body | 说明 |
| --- | --- | --- | --- |
| GET | `/tickets` | 可选 `state`、`limit` | 工单队列与策略 |
| GET | `/ticket` | `id` | 单张工单 |
| GET | `/flow` | `id` 或 `platform` + `project` + `number` | 只读 flow 视图 |
| POST | `/flow/start` | `platform`、`project`、`number`；可选 `dir`、`baseRef`、`run`、`dryRun` | 从 open issue 建去重工单并返回 flow；`dryRun` 只返回计划 |
| POST | `/ticket/create` | `platform`、`project`、`title`；可选 `body`、`number`、`dir`、`baseRef`、`run`、`dryRun` | 新建工单；`dryRun` 不写队列 |
| POST | `/ticket/run` | `id` | 启动 queued 工单；`dryRun` 只预览 |
| POST | `/ticket/cancel` | `id` | 取消工单；安全动作 |
| POST | `/ticket/retry` | `id`；可选 `run`、`dryRun` | 重试 failed / cancelled / skipped 工单 |
| POST | `/ticket/poll` | 可选 `platform`、`project`、`run`、`dryRun` | 扫描触发并入队 |
| POST | `/ticket/message` | `id`、`message`（≤8000）；可选 `requestId` | 向 running 且有 sessionId 的 worker 发送 steer（进入目标 inbox 的下一 step 边界；`requestId` 幂等重放） |
| POST | `/ticket/help` | `id`、`question`（≤600）；可选 `options`、`context`、`blocking` | worker 发起求助；blocking 时工单转 `waiting_input`（非 blocking 只记 `noted`） |
| POST | `/ticket/answer` | `id`、`answer`（≤4000）；可选 `by` | 回答 `waiting_input` 工单，runTicket 等待循环将答案 steer 回 worker |
| POST | `/ticket/plan` | `requirement`；可选 `targets: [{platform, project}]`、`dryRun` | 提交需求到按项目区分的 planner 会话拆工单 |
| GET | `/router` | — | 读取 Router 会话信息（启用时懒创建并返回 sessionId/leadSessionId/cwd） |
| POST | `/ticket/sessions/archive` | 可选 `dryRun` | 一次性归档历史工单 worker 会话（只写本机会话归档状态，不写远端）；`dryRun` 只列出会话 id |
| POST | `/ticket/refresh` | `id` | 只读刷新该工单 PR 的 checks/评审/可合并状态，回写 `ticket.pr`（幂等） |
| POST | `/ticket/rework` | `id`；可选 `reason`、`run` | 在原 worktree/分支上开一轮返工（不重置），queued 后可 `run` 启动 |
| GET | `/inbox/attention` | — | 待我处理聚合（待回答/待审批/待评审/可合并/卡住）与未读数 |
| POST | `/inbox/read` | 可选 `keys` | 标记已读（默认全部） |
| GET | `/epics` | — | Epic/父需求列表 |
| GET/POST | `/epic` | GET `id`；POST `requirement`、可选 `title`、`targets` | Epic 进度聚合 / 创建 Epic |
| GET | `/health` | — | 健康与诊断（卡住工单、租约、队列计数、Router/planner） |

工单路由全部要求 `ticketsEnabled: true`。`/ticket/create`、`/ticket/run`、`/ticket/retry`、`/ticket/poll` 与 `/flow/start` 还要求 `writeEnabled` + `allowRepos`；`/ticket/cancel` 不受写门控。`/flow` 与 `/tickets`、`/ticket` 是只读。

`ticket_create` 还接受 `parent`（epic id）、`priority`（1–5，默认 3）、`execution: { backend: 'local'|'anydev', envId?, execHandle?, cwd?, baseBranch?, unsandboxed? }`、`dependsOn: ['tkt-...']`；`ticket_run` 支持 `force: true` 跳过未完成依赖检查（默认未满足返回 409 `conflict`）。`execution` 为 anydev 时创建阶段调用 dsh-anydev 只读 `/api/dsh-anydev/resolve` 补全 `execHandle` 与 `envStatus`/`expectedStopTime`快照，运行前再次校验，环境不可用显式失败、不回退本地。

`baseRef` 是可选的 worktree 起始 ref（如 `origin/main`），由 `safeBaseRef` 校验；非法或无法解析时回落默认 base 并记 warning。`ticketWaitForChecks` 开启后，`ticketAutoPr` 创建的 PR 会用与 `pull_checks` 相同的只读适配器能力轮询 CI，结果写入工单 `checks` 字段与 flow 阶段（`checks-waiting` / `checks-failed`）；只记 warning，不影响工单状态，也从不自动合并。

类型与事件字段的完整定义见 `src/shared/contracts.ts` 与 `src/host/services/ticket-store.ts`。

## 相关文档

文档索引以 [README.md](../README.md) 的「文档导航」为准。
