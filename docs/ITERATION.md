# 迭代与协作手册

本手册把 2026-12 的三方评审（架构 / 产品 / 研发流程）收敛为一套可执行规则，并用 GitHub issues + milestone 跟踪自身迭代。它只描述流程，不替代 [README](../README.md) 与 [ARCHITECTURE](./ARCHITECTURE.md)。

## 结论

- 主循环：**待我处理 → 定位到仓库/分支 → 用工单或人工修复 → PR → CI + 人工评审 → 合并并删分支**。
- 用 dsh-tracker 管自己的项目时：GitHub issue 是唯一需求源；milestone 是时间盒；PR 是唯一进入 `main` 的通道。
- 不自动合并、不自动 bump 版本、不自动打 tag/发版；发版只由维护者明确要求后按既定入口执行。
- 工单（ticket）是「修复」这一步的可选执行器，不是第四个产品；`done` 只代表 worker 正常结束，不代表可以合并。

## 1. 角色与节奏

| 节奏                   | 谁                 | 做什么                                                                                                   | 退出条件                                                           |
| ---------------------- | ------------------ | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| 每周一次（30–45 分钟） | 人 + 只读 agent    | `tracker issues state=open` / `milestones` / `issue` 读详情；按 DoR 补全、去重、定优先级、归入 milestone | 每个 ready issue 有 type/priority/验收标准；当前 milestone WIP ≤ 2 |
| 每次开工前             | 人                 | 确认 issue 已 ready、已分配 milestone、无重复工单；`git fetch origin main`                               | 基线与 `origin/main` 一致                                          |
| 修复                   | 人 或 工单 worker  | 分支/ worktree 改代码 + 本地测试；worker 由引擎自动 commit                                               | 本地 `pnpm run check` 通过，diff 聚焦                              |
| 提交评审               | 人（或受控 agent） | push 分支 → 开 PR（先 draft 也可）→ 写 `Closes #N`、验证与风险                                           | PR 创建成功、标题含 issue 号                                       |
| 评审与合并             | 人                 | 看 `pull` / `pull_checks` / `pull_review_comments` / CI；确认非 draft、CI 全绿、评论已解决               | squash merge + `deleteBranch: true`                                |
| 收尾                   | 人 或 只读 agent   | issue 关闭 / 评论留痕、清理 worktree 与本地分支、CHANGELOG `[Unreleased]`                                | issue closed、无残留 worktree、main CI 绿                          |

## 2. Issue 准入（DoR）与优先级

一个 issue 进入 milestone 前必须写清：现状/复现步骤、期望行为、**可检验的验收标准**、范围外说明、涉及模块与测试方式。缺项标 `status:needs-info`，不进 milestone。

- 标签：`enhancement` / `bug` / `documentation` / `test`（GitHub 默认标签，已够用）；优先级写在标题前缀 `[P0]`–`[P3]`，避免新增自定义标签体系。
- 优先级：**P0** 阻断/数据丢失/安全（当天）；**P1** 当前 milestone 必须做；**P2** 下个 milestone 候选；**P3** 冰盒，季度复审。
- 关闭：重复/不做——先 `issue_comment` 说明理由，再 `issue_update state=closed`；不删除有讨论的 issue。
- 建单前先搜重（`tracker issues q=…`）；agent 建单尽量带同一个 `idempotencyKey`。

## 3. Milestone 规则

- 一个 milestone = 一个有截止日期的目标，不是积压池：名称带月份（如 `2027-01 · 项目追踪体验与可靠性`），在 `description` 写目标与退出条件。
- **不用版本号当 milestone 名**：避免与「不主动 bump 版本」纪律混淆。
- 退出条件：Must 级 issue 全关；`main` 上 `pnpm run check` 与 `pnpm run verify` 通过；CI 4 矩阵绿；CHANGELOG `[Unreleased]` 已记录；没有未解决 P0/P1。
- WIP ≤ 2：同一时间最多两个处于 `running`/`in-progress` 的 issue。
- 结束后 `milestone_update state=closed`；未完成 issue 明确改挂下一个 milestone 或降级，不默默顺延。

## 4. 分支与 worktree

- 人工分支：`<type>/<issue 号>-<短 slug>`，例如 `fix/8-ticket-write-gate`、`docs/12-iteration-playbook`。
- 工单引擎分支：`ticket/<ticketId>`（现状固定，不可配置）；在源 issue 评论里记 ticketId ↔ 分支/PR 映射。
- 需要一个 issue 一个分支；并行处理多个 issue 或不想打断主工作区未提交改动时用 `git worktree add`。
- 工单 worktree 在 `stateDir/worktrees/<ticketId>`；`ticketCleanup: true` 时引擎在 done 后删除 worktree 与本地 `ticket/<id>` 分支（仅当有 PR/push 或 0 提交；无 PR 的未推送提交保留）；默认 false，手工 `git worktree remove <path>`、`git branch -d <branch>`、`git worktree prune`。
- 工单引擎建 worktree 前会 `git fetch origin <base>` 并用 `origin/<base>` 作基线（fetch 失败回落本地 base 并记 warning）；`worktree.baseSource` / `baseFetched` 可见来源。

## 5. PR 要求

- 一个 PR 一个目的，尽量 ≤ 400 行 diff；不顺手重构无关代码；`src/`（TypeScript）改动后运行 `pnpm run build` 生成 `dist/`（不入库；CI 的 `build:check` 会校验）；不要手改 `dist/`。
- 正文：问题 / 改动 / 验证（命令与结果）/ 风险与回滚 / 影响文档；必须包含 `Closes #N` 才会在合并后自动关 issue。
- ticket autoPr 现在是 **draft PR**，正文在 GitHub 上自动含 `Closes #N`（#10）；转 ready 用 `pull_ready` 或界面「标记为可评审」（Gitee 不支持），或人工点 Ready for review。
- 超过 1 个提交或需要说明决策时用 merge，否则 **squash**；不用 rebase merge（改写 SHA）。
- 禁止 force-push `main`；禁止直接推 `main`。

## 6. 评审、CI 与合并

CI（`.github/workflows/ci.yml`）：`ubuntu-latest` × `windows-latest`、Node `22.x` × `24.x` 四个矩阵，每个都跑 `pnpm install --frozen-lockfile` → `pnpm run check`（build:check → typecheck → format:check → lint → test）→ `pnpm pack --dry-run`。

合并前逐项确认：

1. PR 非 draft（ticket 产物用 `pull_ready` / 界面「标记为可评审」转 ready；Gitee 仍人工点 Ready。已解决 #10）。
2. `pull_checks` 的 state 为 `success`；`none` 视为未满足（没跑过不等于通过）。
3. `pull_review_comments` 没有未解决评论；已提交评审用 `pull_reviews` 读（GitHub；Gitee 无 endpoints；工蜂读 MR review 的 reviewers）。
4. 单账号无法 approve 自己的 PR：没有第二评审人时由人看 diff + 评论留痕 + 人工合并，不强行建立 approve 流程。
5. `pull` 取**最新** `head.sha`，`pull_merge` 必须带 `expectedHeadSha`，`method` 默认 `squash` 或 `merge`，`deleteBranch: true`。
6. 合并后核对 `branchDeleted: true`；Gitee 返回 `null` 时 `git ls-remote --heads origin <branch>` 验证。
7. 合并后确认 issue 已关闭（否则 `issue_update state=closed` + `issue_comment` 记 PR/SHA），并清理本地 worktree/分支。

### 本地等价门禁

```powershell
pnpm run check        # build:check → typecheck → format:check → lint → test
pnpm run verify       # scripts/verify-package.mjs
```

GitHub 侧目前 **`main` 没有分支保护**（2026-12-24 查 `/branches/main/protection` 返回 404）。建议后续在仓库 Settings 里加：require PR、require 4 个 CI 检查、禁止 force push/直推；需要审批时可加 1 个 approval。这属于仓库设置，改动前请维护者确认。

## 7. 风险与防护（来自架构评审）

| 风险                                                                | 防护                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| agent 拿到 `pull_merge`/`pull_review` 后自动合并或自我批准          | 长期保持 **`agentWrites: false`**；工单引擎由人经 `ticket_run` / UI 触发时的 push/PR/回帖只要求 `writeEnabled` + `allowRepos`，不依赖 `agentWrites`；#8 起 agent 工具的 `ticket_create`/`ticket_run`/`ticket_retry`/`ticket_poll` 也要求 `agentWrites`（`ticket_cancel` 除外）。确需 agent 整理 issue 时，短窗口打开、人工盯、用完立刻关回并 `tracker status` 复核 |
| `allowRepos: []` = 不限制可写仓库                                   | 收紧为当前要改的仓库列表；它同时约束 PR push、回帖、删分支。**#8 起** `ticket_create` 的显式 `dir` 必须在 `localRoots` / DSH workspace 根内（不是任意绝对路径），越界 `forbidden`                                                                                                                                                                                  |
| mention 触发的工单会把外部评论当指令交给自动 worker（提示注入，P0） | **已在 #7 修复**：mention 工单 `requiresApproval:true`，即使 `ticketAutoRun:true` 也不自动运行（pump/queue/runTicket 均拦），必须人 `ticket_run` / 界面「确认并运行」；worker 会话钉在 `workspace-write` 沙箱（`workerSandbox`），prompt 加不可信来源边界。仍建议 `ticketMentions: []` 按需开启                                                                    |
| 标签误触发批量 worker                                               | `ticketLabels` 只放 `agent:ready`；`ticketMentions` 保持空；`ticketAutoRun: false`，人工逐个 `ticket_run`。标签用完即摘                                                                                                                                                                                                                                            |
| 工单写入口绕过统一写门、`dryRun` 仍会 git push                      | **已在 #8 修复**：工单工具写 action 加 `agentWrites`，HTTP 路由与引擎 `runTicket` 走统一 `writeEnabled` + `allowRepos`；`dryRun` 下 `runTicket` 不 push、不开 PR、不回帖；push 记 `ticket.push` 审计；`dir` 限域                                                                                                                                                   |
| `ticket_retry` 会强删 worktree 与分支                               | 只对 failed/cancelled/skipped 且未 push 的工单用；已 push / 有提交的 PR 返工用人工追加提交，不要 retry                                                                                                                                                                                                                                                             |
| worker 可能改版本号/CI/敏感文件，引擎 `git add -A` 全收             | 本地 `.git/hooks/pre-commit` 有 version-guard，另需 CI 门禁与人工 diff 审查；本次评审建议后续加版本号不变检查与路径限制                                                                                                                                                                                                                                            |
| `ticket done` 不等于 PR 可合                                        | 必看 `pull` / `pull_checks`；push/PR 失败只会记 `warning`，PR 可能根本不存在                                                                                                                                                                                                                                                                                       |
| 多 DSH 进程/实例共享 stateDir                                       | 同一仓库只让一个 DSH 实例跑工单泵；`serialize` 是进程内的                                                                                                                                                                                                                                                                                                          |
| 本地审计尽力而为、会被裁剪                                          | 以 GitHub issue/PR/CI 记录为准；关键决定在 issue 评论留痕                                                                                                                                                                                                                                                                                                          |
| Gitee 差异（无评审接口、`branchDeleted: null`、TOCTOU）             | 此流程先在 GitHub 跑通；Gitee 仅只读或人工                                                                                                                                                                                                                                                                                                                         |

## 8. 本轮评审优先级路线图

**阶段 1 —— 先修 P0/P1（本 milestone，2027-01）**

- #7 P0：mention 触发自动 worker 的信任边界
- #8 P1：工单写入口统一写门 + `dryRun` 不 push + `dir` 限域
- #9 P1：运行中工单详情自动刷新
- ~~#10 P1：autoPr `Closes #N`、draft 转 ready、worktree/分支清理、基线 fetch~~（已实现，见 CHANGELOG `[Unreleased]`；真实 PR 的完整流程待真机复跑）
- ~~#11 P1：读能力缺口（`pull_reviews` / `mergeable` / required checks）~~（已实现：见 CHANGELOG `[Unreleased]`；新增 `pull_reviews` / `pull_readiness`）
- #4 真实环境 `ticketAutoPr` push + draft PR 验证

**阶段 2 —— 把产品核心循环连起来（在阶段 1 之后）**

- #2 本地仓库快捷动作（复制路径、在文件管理器/终端打开）
- #3 「需要注意」规则补全（behind / 无上游 / stash），统计不重叠
- ~~跨仓库「待我处理」收件箱（指给我、请我评审、我的 PR/CI 失败）；先只读~~（已实现 #26：`inbox` action + `GET /inbox` + UI「待我处理」页签，GitHub 三路 Search，Gitee 标 unsupported；见 CHANGELOG `[Unreleased]`）
- ~~本地 ↔ 远端精确互链（当前分支对应 PR / issue）~~（已实现 #29：`local/links` 路由 + LocalDetail 的「当前分支关联」按需查询；见 CHANGELOG `[Unreleased]`）
- ~~自上次查看后的增量摘要（`lastSeen`）~~（已实现 #31：`changes` action + `GET /changes` + `POST /changes/mark` + UI ChangesStrip；GitHub 收件箱 updatedAt 增量，Gitee 标 unsupported；见 CHANGELOG `[Unreleased]`）

**阶段 3 —— 复盘与扩展（前两阶段验证后再做）**

- ~~周报/站会摘要导出~~（已实现 #34：`digest` action + `GET /digest` + UI 周报预览/复制；见 CHANGELOG `[Unreleased]`）；~~仓库置顶/分组/忽略~~（已实现 #35：`local/prefs` 路由 + LocalPrefControls + 本地 stateDir 偏好；见 CHANGELOG `[Unreleased]`）~~只读里程碑进度汇总~~（已实现 #33：`milestone_progress` + `GET /milestones/summary` + UI「复盘」页签；见 CHANGELOG `[Unreleased]`）

**明确不做/暂缓**

- 不再扩张工单引擎（不自动合并、不自动 PR）；不新增远端 API 覆盖（releases/wiki/webhook 等）；不自建通知中心或后台常驻服务；不替代 IDE；不做 Jira 式重项目管理；（已接入工蜂；GitLab 暂不做）。

## 9. 发版与回滚

- 普通 PR **不改 `package.json#version`、不打 tag、不改 CHANGELOG 的已发布段**；只在 `CHANGELOG.md` 的 `[Unreleased]` 留记录。
- 发版由一个独立 release 提交完成（只改 `package.json`、`CHANGELOG.md`、README 版本行），随后打附注 tag `vX.Y.Z`；先通过 `pnpm run check && pnpm run verify` 再推 `main` 与 tag。
- 重写后的 TypeScript 代码从 `v0.1.0` 起按本流程执行；重写前 JS 版本的历史保存在本地备份 bundle 中，不属于当前仓库历史。
- 回滚：合错 → `git revert <commit>` 开 revert PR，不 force-push；未合的坏 PR 直接关；工单失败/取消由引擎丢弃 worktree（已 push 的分支人工处理）。

## 10. 用 dsh-tracker 自驱：每轮动作清单

1. `tracker status` → 确认 `writeEnabled: true`、`agentWrites: false`、`allowRepos` 已收紧。
2. `tracker issues state=open` / `milestones state=all` → 读出 milestone 内 open issues；`issue` 看详情与评论。
3. 只读 agent 出 triage 建议；需要写（改 milestone/标签/评论）时由人操作 GitHub UI，或短窗口开 `agentWrites` 并人工盯。
4. `git fetch origin main`；按 issue 建 `<type>/<n>-<slug>` 分支或 worktree。
5. 人工修复，或 `tracker ticket_create`（`run:false` 先看计划）→ `ticket_run`；`ticket(ticketId)` 看结果。
6. push 分支 → `pull_create`（或工单 autoPr）；PR 正文写 `Closes #N`、验证、风险。
7. `pull` / `pull_checks` / `pull_review_comments` 读；等 CI 4 矩阵绿；人工评审。
8. 人合并：`pull_merge expectedHeadSha … method=squash deleteBranch=true`（或 UI）；核对 `branchDeleted`。
9. 关 issue、评论留痕、清理 worktree/分支、`CHANGELOG` `[Unreleased]` 更新；`pnpm run check`。
10. 下轮从 1 开始；不自动 bump 版本。

## 10.5 最小 flow（#6，已实现）

1. `tracker({ action: 'flow_start', platform: 'github', project: 'owner/repo', number: 5, dir: 'D:/…/repo' })`：读 open issue + 最近评论，建一张去重的手动工单（`flow:owner/repo#5`）并返回 flow。默认只排队；`run: true` 才启动 worker。`dryRun: true` 只返回计划不写队列。
2. `tracker({ action: 'ticket_run', ticketId })` 启动 worker；`tracker({ action: 'flow', ticketId })` 或 `flow(platform, project, number)` 看 `stage` / next steps / timeline。
3. 提交前验收：配置 `ticketVerifyCommand: 'pnpm run check'`；通过才 commit → autoPr（`Closes #N`）→ 结果回帖；失败 → 工单 `failed`（`verification.ok:false`），不 commit/push/PR/回帖。
4. PR 阶段：`pull_ready`（draft→ready）→ `pull_checks` / `pull_readiness`（blocker/warning 建议）→ 人 `pull_merge`（绝不自动合并）。
5. 收尾：`ticketCleanup: true` 时 done 后清 worktree/本地分支；issue 由 `Closes #N` 自动关；检查 `flow.stage` 为 pr-merged / cleaned。

> 这个最小 flow 的编排（flow_start → ticket → verify → PR → readiness → merge → cleanup）由单测覆盖；其中真实 DSH `ticketAutoPr` 的 **worker → push → draft PR → 回帖** 已在 2026-12-24 真机跑通（见 #4 与 README「验证状态」），真实 **flow_start 编排** 本身仍只由单测覆盖。

## 11. 真机 PR 全流程（可复现，2026-12-24 已实跑 #8/#7/#9）

本轮三个真机 PR（[#14](https://github.com/luocheng812/dsh-tracker/pull/14)、[#15](https://github.com/luocheng812/dsh-tracker/pull/15)、[#16](https://github.com/luocheng812/dsh-tracker/pull/16)）都按下面步骤走完：

1. `git fetch origin main`（本机需代理时：`git -c http.proxy=http://127.0.0.1:7890 fetch origin --prune`），`git switch -c fix/<issue>-<slug> origin/main`。
2. 改代码 + 测试：`pnpm run build`（改了 `src/` 才需要）→ `pnpm run check` 全绿（当前 **203 tests**）；`CHANGELOG.md` 只加 `[Unreleased]`，不动版本号。
3. 提交并 `git push -u origin fix/<issue>-<slug>`（同样可带 `-c http.proxy=…`，输出 `new branch` 即成功）。
4. `tracker` 工具 `pull_create`（platform github / project luocheng812/dsh-tracker / title / head / base main / body），正文包含改动、验证结果与 `Closes #N`。
5. 等 CI：`pull_checks` 轮询到 `state: success` 且 4 个矩阵（ubuntu 22/24、windows 22/24）全 success（约 1–2 分钟）；`pending`/`none` 不算通过。
6. `tracker` 工具 `pull_merge`：`expectedHeadSha` 用第 5 步 `pull_checks` 输出的 head SHA，`method: "squash"`，`deleteBranch: true`。返回 `merged: true` + `branchDeleted: true`；GitHub 侧 PR 关闭/分支删除，issue 由 `Closes #N` 自动关闭（`tracker issue` 状态应为 `closed (completed)`）。
7. 本地收尾：`git switch main` → 带代理 `git fetch origin --prune` → `git merge --ff-only origin/main` → `git branch -D fix/<issue>-<slug>` → `git status --short` 为空。

工单 autoPr 的等价流程：`ticketCreate(autoPr:true)` → worker → 引擎 push `ticket/<id>` 并开 draft PR（正文自动含 `Closes #N`）→ `pull_ready`（GitHub GraphQL）转 ready → `pull_checks` → `pull_merge`。**已真机实跑（2026-12-24，`ticketAutoPr:true`）**：`tkt-my0uxlzv-c2771374` → commit `82af8c0` → push `ticket/tkt-my0uxlzv-c2771374` → draft PR #24（`isDraft:true`、`Closes #23`、未合并）→ issue #23 回帖；验证后 PR 人工关闭未合并、远端分支已删。同轮还验证了真实 `ticket_cancel`（无远端分支/PR/回帖/审计）与真实超时（`ticketTimeoutSec:30`，30s 后 `failed`，同样无副作用）。真机未覆盖的只剩 Gitee 工单与该流程里 `pull_ready→pull_merge` 这一步的工单自动衔接（`pull_ready`/`pull_merge` 本身在 #14-#16 真机用过）；单测用假 controller + 本地 bare remote 覆盖。

## 12. 关联

- [README](../README.md) · [ARCHITECTURE](./ARCHITECTURE.md)
- 评审来源：架构 / 产品 / 研发流程 三位子代理的只读报告（2026-12-24）；相关 issues 见 milestone [2027-01 · 项目追踪体验与可靠性](https://github.com/luocheng812/dsh-tracker/milestone/1)。
