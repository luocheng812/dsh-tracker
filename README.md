# 项目追踪（dsh-tracker）

> 源码：https://github.com/luocheng812/dsh-tracker · Issue：https://github.com/luocheng812/dsh-tracker/issues

在 DeepSeek Harness（DSH）里集中查看本地 git 仓库与 GitHub / Gitee / 工蜂（git.woa.com）的 Issue、里程碑与 Pull Request / MR。默认先展示本机仓库状态，远端操作按需下钻；写操作默认关闭。

当前版本 **0.1.1**。本地为 TypeScript 源码（`src/`），生成物在 `dist/`（不入库）。文档导航：

- 使用与配置：[README.md](./README.md)（本文件）
- HTTP API 参考：[docs/API.md](./docs/API.md)
- 代码结构与平台契约：[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- 团队协作流程：[docs/ITERATION.md](./docs/ITERATION.md)
- 当前验证范围与未验证项：[docs/VERIFICATION.md](./docs/VERIFICATION.md)
- 变更记录：[CHANGELOG.md](./CHANGELOG.md)

## 能力概览

| 页签 | 内容 | 是否触网 |
| --- | --- | --- |
| 我的项目 | 本机 git 仓库状态：分支、未提交改动、未推送提交、ahead/behind、最近提交、分支列表、远端地址；可按规则标出需要注意的仓库 | 否，只读本机 git |
| 远端 Issue / PR | 已连接平台的仓库、Issue、Milestone、Pull Request / MR、diff、CI 检查、已提交评审、行内评论与合并就绪度 | 是 |
| 工单 | 持久化工单队列；可新建、运行、取消、重试、扫描触发，查看 worker 总结与历史 | 是（worker 与回帖时） |
| 待我处理 | 跨仓库只读收件箱；顶部有「上次查看以来的变化」 | 是 |
| 复盘 | 跨仓库里程碑进度汇总；周报 / 站会摘要（Markdown 可复制） | 是 |

设置入口：**DSH 设置 → 项目追踪**，或 **插件 → 项目追踪 → 配置 dsh-tracker**。

## 安装

这是一个 DSH bundle：`package.json` 声明 `dsh.bundle.patch` 和 `dsh.client`，`cordis.patch.yml` 插入 Host 插件行，`index.js` 导出 `dist/host/index.js`，`dist/client/index.js` 由 DSH 客户端模块加载。

1. 把仓库放在长期保留的目录；desktop profile 以 `link:` 依赖引用它，移动或删除目录等于卸载。
2. 在 DSH 插件管理中以本地目录安装，或调用 `plugin_manager install_bundle`（target 为仓库绝对路径）安装到 `desktop` profile。
3. 首次安装后重启 DSH；之后在设置页保存配置会热重载本插件。
4. 从侧栏打开「项目追踪」，到 **DSH 设置 → 项目追踪** 配置令牌与策略。

本仓库的 `cordis.patch.yml` 只有插件行，不含 `config`；用户配置写在 profile 的 `cordis.patch.yml` 中同 `id` 的覆盖行。

## 在 DSH 里使用

### 我的项目（默认页）

- 顶部统计：本地仓库、需要你处理、未提交、未推送、没有上游。
- 列表默认筛「需要注意」，可切「全部 / 未提交 / 未推送」，支持按名称、路径、远端筛选。
- 规则：「有未提交改动」「有未推送提交」默认计入；可在设置中额外开启「落后上游」「没有上游」「超过 N 天未提交」。
- 详情含未提交改动（逐文件增删行）、未推送提交、最近提交、分支与远端；支持复制路径、在文件管理器中打开。
- 仓库置顶 / 分组 / 忽略保存在本地 `stateDir/localPrefs.json`；「查找关联」按需读取该分支相关 PR / Issue，不自动触网。
- 扫描范围：`localRoots` 为空时使用 DSH 工作区列表及其父目录；否则只扫描列出的绝对目录及其一级子目录。只读 git，不会 commit / push / 切分支。

### 远端 Issue / PR

- 平台能力由适配器的 `CAPABILITIES` 决定，UI 按能力显示操作，不按平台名硬编码。
- Issue / PR 列表每页 25 条；可筛选开放 / 关闭 / 全部；Issue 支持搜索。
- Issue 详情、评论、新建 / 编辑；Milestone 列表、进度、新建 / 编辑 / 删除（Gitee 截止日期必填）。
- PR 详情、变更 diff、对话评论、创建、评审、合并、关闭 / 重新打开；GitHub 支持把 draft 标为可评审。
- PR 检查、已提交评审、行内评审评论、合并就绪度等只读能力因平台而异，见下表。

| 能力 | GitHub | Gitee | 工蜂 |
| --- | --- | --- | --- |
| Issue / Milestone 读写 | ✅ | ✅ | ✅（写仅单测） |
| PR / MR 列表、详情、diff、评论、创建、评审、合并、关闭/重开 | ✅ | ✅ | ✅（写仅单测） |
| 评审结论 | approve / request_changes / comment | force | approve / request_changes / deny / comment |
| CI 检查 / 合并就绪度 | ✅ | ✅（依赖平台已上报的 check） | ✅（commit status） |
| 已提交评审列表 | ✅ | — | ✅ |
| 行内评审评论 | ✅ | ✅（`position` 为 diff 位置） | — |
| draft 标记为可评审 | ✅ | — | — |
| 跨仓库收件箱 / 周报 / 增量摘要 | ✅ | — | — |
| 新建 PR 支持 draft 标志 | ✅ | ✅ | —（工蜂创建 MR 不传 draft） |

`—` 表示平台未提供或当前适配器不支持，调用会返回 `unsupported`，不会伪造数据。

### 待我处理

- 跨仓库只读收件箱：指给我的 open issue、请我评审的 open PR、我的 open PR 中 CI 失败者；三个查询相互独立，失败写入 `errors[]`。
- 「上次查看以来的变化」以 `stateDir/lastSeen.json` 为游标；无基线时返回 `firstRun: true` 且不调用上游。「标记已查看」只写本地游标，不受写门控。
- 目前仅 GitHub 提供跨仓库收件箱与增量数据源；Gitee / 工蜂返回 `unsupported`。

### 复盘

- 里程碑进度汇总：遍历已连接平台的可见仓库，返回每行 `percent`（`total=0` 时为 0）、`overdue`、`openIssues`、`closedIssues`；单仓库失败进 `errors[]`。
- 周报 / 站会摘要：最近 N 天（1–30，默认 7）已合并 PR、已关闭 issue、新建 PR / issue，生成 Markdown；仅 GitHub 数据源，UI 支持 7 / 14 / 30 天与复制 Markdown。

### 工单

- 默认关闭，需 `ticketsEnabled: true`。队列与状态见「工单」页签：queued / running / done / failed / cancelled / skipped。
- 工单详情显示状态、来源、分支 / worktree、worker 会话、PR、验收结果、错误 / 提醒、总结与历史。
- 操作：新建、创建并运行、运行、取消、重试、扫描触发。运行在独立 DSH worker 会话与 git worktree 中执行；不自动合并、不自动改版本。
- 完整行为与安全边界见下文「工单引擎与 flow」。

## 设置

设置页可改令牌、可写策略、`localRoots`、注意事项规则、工单引擎与各平台高级连接。保存策略通过 DSH `configEditor.edit()` 写回 profile 并热重载本插件；保存令牌写入 DSH 凭据库，不触发配置重载。

### 令牌

- GitHub：`TRACKER_GITHUB_TOKEN`；环境变量回退 `GITHUB_TOKEN`；仍无则可用 `gh auth token`。
- Gitee：`TRACKER_GITEE_TOKEN`；环境变量回退 `GITEE_TOKEN`。
- 工蜂：`TRACKER_GONGFENG_TOKEN`；环境变量回退 `GONGFENG_TOKEN`；请求头 `PRIVATE-TOKEN`。
- 页面只显示已配置 / 未配置、来源和掩码，不回显完整令牌；配置文件不接受明文令牌字段。

### 主要配置项

| 字段 | 默认 | 说明 | 设置页可改 |
| --- | --- | --- | --- |
| `writeEnabled` | `false` | 是否允许写操作（界面与 Host） | ✅ |
| `agentWrites` | `false` | 是否允许 `tracker` 工具的写 action（还需 `writeEnabled`） | ✅ |
| `dryRun` | `false` | 所有写操作只返回计划，不发上游写请求 | ✅ |
| `allowRepos` | `[]` | 可写仓库白名单；空 = 不限制。工蜂支持多级 `group/subgroup/repo` | ✅ |
| `allowHosts` | `[]` | 额外允许的 API 主机名（非内置主机时需填写） | ✅ |
| `localRoots` | `[]` | 本地扫描根目录（每行一个绝对路径） | ✅ |
| `localAttentionBehind` / `localAttentionNoUpstream` / `localAttentionStaleDays` | `false` / `false` / `0` | 额外「需要注意」规则 | ✅ |
| `ticketsEnabled` | `false` | 启用工单引擎 | ✅ |
| `ticketAutoRun` | `false` | 新入队的标签 / 手动工单是否立刻起 worker；mention 工单仍需人工确认 | ✅ |
| `ticketAutoPr` | `false` | worker 提交后 push 工单分支并自动开 PR / MR | ✅ |
| `ticketCleanup` | `false` | done 后清理 worktree 与本地工单分支（无 PR 的未推送提交保留） | ✅ |
| `ticketVerifyCommand` / `ticketVerifyTimeoutSec` | 空 / `600` | 提交前在 worktree 执行的验收命令与超时（10–3600 秒） | ✅ |
| `ticketLabels` / `ticketMentions` / `ticketRepos` | `[]` | 触发标签、提及文本、扫描仓库（`owner/repo` 或 `platform:owner/repo`；工蜂可多级） | ✅ |
| `ticketPreset` / `ticketTimeoutSec` | `standard` / `1200` | worker 会话 preset 与超时（30–3600 秒） | ✅ |
| `github` / `gitee` / `gongfeng` | 启用 | 各平台的 `enabled`、`tokenRef`、`apiBase`（GitHub 另有 `ghCommand`） | ✅ |
| `stateDir` | `$LOCALAPPDATA/dsh-tracker` 或 `~/.dsh-tracker` | 审计、幂等缓存、游标、偏好、工单队列与 worktree 的目录 | ❌（用 `TRACKER_STATE_DIR` 或 YAML） |

配置示例（写在 profile 的 `cordis.patch.yml`）：

```yaml
- id: dsh-tracker
  name: dsh-tracker
  config:
    writeEnabled: false
    agentWrites: false
    allowRepos: []
    allowHosts: []
    localRoots: []
    ticketsEnabled: false
    gongfeng:
      # tokenRef: TRACKER_GONGFENG_TOKEN
      # apiBase: https://git.woa.com/api/v3
```

## tracker 工具

插件向 DSH 的 `tools` 服务注册 `tracker`，并在 `skills` 服务可用时注册同名运行时 skill。读 action 始终可用；写 action 需要 `writeEnabled` 且 `agentWrites` 同为 `true`；工单写 action 还需要 `ticketsEnabled`。

### 读 action

| action | 必填 | 作用 |
| --- | --- | --- |
| `status` | — | 已连接账号、写策略与能力 |
| `projects` | — | 可见仓库（可选 `platform`、`q`、`page`、`limit`） |
| `issues` / `issue` | `platform`、`project`（详情另需 `number`） | Issue 列表 / 详情（详情含评论） |
| `pulls` / `pull` | `platform`、`project`（详情另需 `number`） | PR / MR 列表 / 详情（含最近评论） |
| `pull_checks` | `platform`、`project`、`number` | PR head 的 CI 检查与汇总（`state=none` 不算通过） |
| `pull_reviews` | 同上 | 已提交评审（GitHub、工蜂；Gitee 返回 unsupported） |
| `pull_review_comments` | 同上 | 行内评审评论（GitHub、Gitee） |
| `pull_readiness` | 同上 | 只读合并就绪度建议：`ready` / `blockers` / `warnings` 与合并条件汇总，不执行合并 |
| `milestones` | `platform`、`project` | 里程碑列表（可选 `state`） |
| `local` / `local_repo` | — / `dir` | 本地仓库快照 / 单仓库详情 |
| `inbox` | — | 跨仓库只读「待我处理」（GitHub；其他平台 unsupported） |
| `changes` / `changes_mark` | — | 上次查看后的变化 / 记录本地游标（仅 GitHub 数据源；`changes_mark` 只写本地） |
| `digest` | — | 周报 / 站会 Markdown（`days` 1–30，默认 7；仅 GitHub） |
| `milestone_progress` | — | 跨仓库里程碑进度汇总（可选 `state`） |

### 写 action

`issue_create`、`issue_update`、`issue_comment`、`pull_create`、`pull_comment`、`pull_review_comment`、`pull_review`、`pull_merge`、`pull_close`、`pull_ready`、`milestone_create`、`milestone_update`、`milestone_delete`。

- 校验、写门控、`dryRun`、幂等与审计与 HTTP 路由共用 `services/platform-actions` 中的同一批函数。
- 可带 `dryRun: true` 返回计划；可带 `idempotencyKey`，同一 key 成功重试直接重放结果（24 小时内）。
- `pull_merge` 必须带 `expectedHeadSha`，head 已变或读不到时拒绝合并。
- 工蜂适配器只支持合并方式 `merge`；Gitee 评审仅支持 `force`；`pull_ready` 仅 GitHub。
- 写 action 只操作远端数据，不执行 git commit / push / 切分支。

### 工单与 flow action

`tickets`、`ticket`、`ticket_create`、`ticket_run`、`ticket_cancel`、`ticket_retry`、`ticket_poll`、`flow`、`flow_start`。

- 读：`tickets` / `ticket` / `flow`；其余为写操作，需 `ticketsEnabled`、`writeEnabled`、`agentWrites`（工具侧）与 `allowRepos`。
- `ticket_cancel` 是安全动作：仍需 `ticketsEnabled`，但不受写门控。
- `flow_start` 需要 open issue；按 `flow:<platform>:<project>#<number>` 去重。

## 工单引擎与 flow

工单是持久化工作项，存储在 `<stateDir>/tickets.json`。启用后流程为：

1. 手动创建、标签 / @提及触发，或从 open issue `flow_start` 建工单。
2. `ticket_run` 启动 worker 会话，cwd 指向 `<stateDir>/worktrees/<ticketId>`，分支 `ticket/<ticketId>`；建 worktree 前先 fetch 基线，失败则回落本地 base 并记录 warning。
3. worker 结束后，若配置 `ticketVerifyCommand` 则先执行验收；失败则工单 `failed`，不提交、不 push、不开 PR、不回帖。
4. 引擎在 worktree 执行 `git add -A && commit`；`ticketAutoPr` 开启时 push 工单分支并创建 PR / MR，再向来源 issue 回帖。
5. 永不自动合并、不自动改版本；`ticket/<id>` 分支与 PR 仍需人评审。

- 触发扫描：`ticketRepos` 中 open issue 命中 `ticketLabels`，或评论命中 `ticketMentions`（大小写不敏感、跳过自己的评论），按 `seen` 去重。`ticketsEnabled && ticketRepos` 时每 60 秒自动轮询；`ticketAutoRun` 时每 15 秒泵消费 queued 工单。
- 信任边界：mention 触发工单默认 `requiresApproval: true`，即使 `ticketAutoRun: true` 也不自动运行，必须人工通过 `ticket_run` 或界面「确认并运行」；worker 固定到 `workspace-write` 沙箱，prompt 将 issue / 评论原文标为不可信内容。
- 超时 / 取消：`ticketTimeoutSec` 到时会取消 worker 并标记 failed；`ticket_cancel` 可停止 queued / running；`ticket_retry` 接受 failed / cancelled / skipped。
- `dryRun: true`：`ticket_create` 只返回计划不写队列；`ticket_run` / `ticket_retry` / `ticket_poll` 只预览；`runTicket` 下仍可本地提交但不 push、不开 PR、不回帖。
- `dir`：显式传入时必须是 `localRoots`（为空时为 DSH 工作区根及父目录）内的绝对路径，否则 `forbidden`。
- 重启恢复：上个进程遗留的 running 工单标为 failed，可用 `ticket_retry` 重来。
- 最少 flow 视图：`flow_start` 建工单并返回 flow；`flow` 只读返回阶段、issue、工单、worktree / 分支、会话、PR、就绪度与下一步建议。阶段由工单字段派生，不维护额外状态。
- 回帖与自动 PR 的逻辑幂等键：`ticket-result:<id>`、`ticket-pr:<id>`。`Closes #N` 仅在 GitHub autoPr 正文中生成。
- 平台注意：工蜂新建 MR 不支持 draft；Gitee / 工蜂的 review 与 merge 能力差异见上表。

## 安全边界

- 路由注册在 DSH `connection.fetch` 的 owner 认证通道；写路由拒绝 `Sec-Fetch-Site: cross-site`。
- `project`：通常 `owner/repo`；工蜂允许 `group/subgroup/repo`，最多 20 段、总长 ≤ 500；每段仅 Unicode 字母数字和 `_ . -`，拒绝 `.`、`..`、反斜杠、`?`、`#`、空白、`%`。`number` 仅 `[A-Za-z0-9][A-Za-z0-9_-]{0,63}`；`state` 仅 open/closed/all；`page` / `limit` 有范围校验。
- 令牌只来自 DSH 凭据库、环境变量或 GitHub 的 `gh auth token`；不写日志或界面；错误文本经脱敏。
- 写操作不重试；GET 在可重试的网络 / 限流错误上最多重试 2 次，单次请求超时 20 秒。GitHub 403 限流按 `rate_limited` 处理，普通 403 仍是 `forbidden`。
- 所有写操作经 `services/writegateway` 审计到 `stateDir/audit.jsonl`；幂等缓存位于 `stateDir/idempotency.json`（TTL 24 小时）。
- 客户端只请求本插件 `/api/dsh-tracker/*` 路由，不读取其他插件 DOM、不注入外部脚本、不写 localStorage。

## 验证状态

完整记录与证据见 [docs/VERIFICATION.md](./docs/VERIFICATION.md)。摘要：

- 已验证（本地）：typecheck、构建、lint、格式、353 个测试（352 通过、1 跳过、0 失败）、包元数据检查。
- 已验证（真实工蜂只读）：账号连接、项目列表 / 搜索、多级 group 的 Issue / MR 列表、Issue / MR 详情、MR diff、评论、评审列表、CI 状态、合并就绪度，以及 `unsupported` 返回路径。
- 未验证：工蜂写操作与 GitHub / Gitee 当前版本的真实网络调用；TS 重写后的真实 DSH worker 工单闭环；设置页图形化走查。

## 开发

需要 Node.js ≥ 22。

```sh
pnpm install
pnpm run build         # esbuild：dist/host/index.js、dist/client/index.js
pnpm run build:check   # 校验 dist/ 与源码一致
pnpm run typecheck     # tsc --noEmit（strict）
pnpm test              # node --test "test/**/*.test.ts"
pnpm run lint          # eslint . --max-warnings=0
pnpm run format:check  # prettier --check .
pnpm run check         # build:check → typecheck → format:check → lint → test
pnpm run verify        # scripts/verify-package.mjs
```

源码目录：`src/shared/`（契约与平台元信息）、`src/host/domain/`（纯领域逻辑）、`src/host/services/`（应用服务）、`src/host/platforms/`（适配器）、`src/host/routes/`（HTTP 路由）、`src/host/tools/`（`tracker` 工具）、`src/client/`（React 客户端）；测试目录 `test/{platforms,domains,server,tickets,flows,client}`。

`docs/DETAIL.md` 与 `docs/DETAIL.zh.md` 是 DSH 插件详情页要求的单行图片文档，只引用 `docs/preview.svg`；使用说明在 README 和 locale 的 `meta.description` 中。

---

English: [README.en.md](./README.en.md)
## 执行位置（local / anydev）与运行中督导

- **执行位置**：`ticket_create` 可带 `execution: { backend: 'local' | 'anydev', envId?, execHandle?, cwd? }`；默认 `local`。
  - `local`：现有行为——本地 `worktree` + 本地 session。
  - `anydev`：必须在 DSH 里注册了 `execHandle`（`anydev-<域名>`）；`envId`、`execHandle`、绝对 `cwd` 记录在 ticket 的 `execution` 字段。
- **只读关联（anydev resolve）**：创建 anydev 工单时，tracker 通过 DSH connection 的进程内 Fetch 调用 dsh-anydev 的 `GET /api/dsh-anydev/resolve`（只读）：自动补全 `execHandle`（由 `envId`/domain 推导），并把 `envStatus`、`expectedStopTime`、`resolvedAt` 快照写入 `execution`。环境未运行/未注册 exec-host/anydev 不可用时只记录 `executionWarning` 与 history warning，**不阻塞创建**。运行前 `runTicket` 会再次解析：环境非 running 直接 `failed`（不回退本地），`expectedStopTime` 30 分钟内到期记录 warning。
- **UI**：创建表单输入 envId 后可点「解析环境」显示环境名/状态/execHandle/预计休眠时间；工单详情显示环境状态与预计休眠时间，以及 `executionWarning`。
- **`anydev` 执行语义**：模型、会话、inbox、Session 日志仍在本机 DSH；文件/命令工具通过 DSH `exec-host` 在 anydev 上执行。工单引擎在远端 `cwd` 下建 `.dsh-worktrees/<ticketId>` 与 `ticket/<ticketId>` 分支，远端 verify / commit / push；失败显式 `failed`，**不会回退到本地**。
- **远端限制**：DSH 的 worktree 插件与 exec-host 互斥；本插件直接在远端用 git 建 worktree。远端仓库须已存在于 `execution.cwd` 并是 git checkout。
- **运行中督导**：`ticket_message`（HTTP `POST /api/dsh-tracker/ticket/message`，UI 工单详情里的“发送 steer”）。
  - 仅 `state === 'running'` 且已有 `sessionId` 的普通工单可发；通过 DSH `sessionController.prompt({ mode: 'steer' }, signal)` 写入目标 `nextStep`。
  - 只发文本（≤8000 字符）；不等待回复；`accepted/messageId` 只表示进入目标 inbox，不代表已被读取或回复；不打断当前工具执行。
  - 相同 `requestId` 重放时复用上次结果，不重复发送；记录在 ticket 的 `messages`（最多保留 20 条）与 `history`。
  - 目标非 running、无 session、session 非 live、DSH controller 不可用：明确错误，不静默。
- **契约**：`ticketId` 归 tracker；`sessionId` 归 DSH；`envId`/`execHandle` 归 anydev。工单只存 ID 与只读引用，不复制会话或环境状态。

## 自动编排：Router 收件箱、并行 worker、规划 agent

- **并行 worker**：`ticketMaxConcurrent`（默认 1）控制同时运行的 worker 数；`queueTicketRun` / `pumpTickets` 不再全局串行，每个 ticket 独立 session + worktree。
- **Router / supervisor session**：`ticketRouterEnabled: true` 时，tracker 自动创建并持久化一个 Router session（`~/.dsh-tracker/router.json`，cwd `~/.dsh-tracker/router`）。worker 遇到需要决定的阻塞问题时调用 `ticket_help`；答案由 `ticket_answer`（人或 Router agent）注入，worker 被 steer 后继续。
  - 配置：`ticketRouterEnabled`、`ticketRouterSessionId`、`ticketRouterCwd`、`ticketRouterPreset`、`ticketLeadSessionId`（Router 升级给人时的目标 session）。
  - Router 的指令：读取 `[HELP] ticket=... question: ... options: ... blocking: true` 格式；用 tracker 工具 `ticket_answer` 回答，必要时用 `session_send_message` 升级到 `ticketLeadSessionId`。
- **状态**：新增 `waiting_input`（worker 求助、等待回答）；`ticket_help` 记录 `help: {question, options, blocking, status, answer, routerSessionId}`；`ticket_answer` 记录 answer，runTicket 等待循环检测到后 steer 回 worker 并恢复 `running`。DSH 重启时 `waiting_input` 与 `running` 一样被 recover 为 `failed`（可 retry）。
- **规划 agent**：`ticket_plan`（或 `POST /api/dsh-tracker/ticket/plan`）提交需求（`requirement`、可选 `targets: [{platform, project}]`）到**按项目区分的 planner session**（`~/.dsh-tracker/planners.json`）。planner 是普通 DSH session（有 tracker 工具），按提示把需求拆成若干 ticket 并调用 `ticket_create`；跨 repo 需求由 planner 为每个 repo 创建 ticket。
- **工具/路由**：`ticket_help`、`ticket_answer`、`ticket_router`、`ticket_plan`；`POST /api/dsh-tracker/ticket/help|answer|plan`、`GET /api/dsh-tracker/router`。

- **依赖（dependsOn）**：`ticket_create` 可带 `dependsOn: ['tkt-...']`；`pumpTickets` 只启动所有依赖工单都已 `done` 的 queued 工单。依赖未满足时工单保持 queued；缺失/失败的依赖不会触发启动。`ticket_plan` 的 planner 也会被提示用 dependsOn 表达顺序。
- **求助超时**：`ticketHelpTimeoutSec`（默认 3600，60–86400）独立于 worker turn 超时；`ticketHelpTimeoutAction`：`failed`（默认）/ `cancel` / `stay`。
- **非阻塞求助**：`ticket_help` 传 `blocking: false` 只记 `help.status='noted'`（工单保持 running，不进入等待）；Router 可读后决定是否 steer。
- **UI**：工单列表/筛选/统计含 `waiting_input`；详情显示求助问题/选项/回答，waiting_input 时有回答输入框（调用 `ticket/answer`）与取消。

- **配置项（Router/并行/超时/基线分支）**：`ticketMaxConcurrent`（默认 1，1–32）、`ticketRouterEnabled`（默认 false）、`ticketRouterSessionId`、`ticketRouterCwd`、`ticketRouterPreset`、`ticketLeadSessionId`、`ticketHelpTimeoutSec`（默认 3600，60–86400）、`ticketHelpTimeoutAction`（failed/cancel/stay）。这些都能在 DSH 设置 →「项目追踪」里编辑（`settings.ts` 的 EDITABLE_KEYS）。
- **Router 会话**：首次 `ticket_router` 或打开「工单」页的 Router 栏（`GET /router`）时会懒创建，标题设为「任务路由 / Router」；工单页有「打开 Router 会话」按钮（`ctx.uiWorkspace.openSession`）。
- **基线分支**：`execution.baseBranch` 可指定工单 worktree 的起点分支；默认取该 checkout 当前分支。主检出的未提交改动**不会**进入工单 worktree（工单从分支 HEAD 建），如有会在 ticket history 记一条 info。
