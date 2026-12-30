# 迭代与协作手册

本文约定如何用 issue、milestone、PR 和工单推进改动。当前版本背景（0.1.x 重写线）见 [CHANGELOG](../CHANGELOG.md)，技术与接口见 [ARCHITECTURE](./ARCHITECTURE.md) 与 [API](./API.md)。

## 基本原则

- 需求以 issue 跟踪，milestone 表示有截止日期的目标；不用版本号命名 milestone。
- 功能改动通过分支 + PR 进入 `main`；纯文档整理、发版提交可由维护者直接提交（本仓库有直接提交的先例，团队可按需收紧保护）。
- 不自动合并、不自动升版本、不自动打 tag。工单 `done` 只表示 worker 正常结束，不等于可以合并。
- 工单是修复步骤的可选执行器，不替代代码评审、CI 或人的合并决定。

## 每周与每个 issue

| 时点 | 角色 | 动作 | 完成条件 |
| --- | --- | --- | --- |
| 每周一次 | 人 + 只读 agent | 用 `tracker` 读 open issues / milestones，补全验收标准，去重、定优先级、归入 milestone | ready issue 有验收标准；当前 milestone WIP ≤ 2 |
| 开工前 | 人 | 确认 issue 清晰、无重复工单；`git fetch origin main`；从最新 `main` 建分支或 worktree | 基线与远端一致 |
| 修复 | 人 或 工单 worker | 分支上改代码 + 测试；worker 由引擎自动 commit | 本地 `pnpm run check` 通过，diff 聚焦 |
| 提交评审 | 人 / 受控 agent | push 分支、开 PR；写清问题、改动、验证、风险与回滚；引用 `Closes #N`（GitHub） | PR 创建，正文完整 |
| 评审合并 | 人 | 看 PR 详情、checks、评审、行内评论；确认非 draft 且必要检查通过 | 人工合并并删源分支（平台支持时） |
| 收尾 | 人 / 只读 agent | 关闭 issue、留评论、清理 worktree / 分支、补 CHANGELOG | issue 关闭，无残留 worktree，`main` CI 绿 |

## Issue 与 Milestone

- issue 进入 milestone 前，正文至少包含：现状 / 复现、期望行为、可检验的验收标准、范围外说明、涉及模块与测试方式。
- 建议标签：`enhancement` / `bug` / `documentation` / `test`；优先级可放在标题前缀 `[P1]` 等，避免过早建立复杂标签体系。
- 建单前先搜索是否重复（`tracker issues q=...`）；agent 建单可带 `idempotencyKey` 便于重试。
- 关闭重复 / 不做项前，用 `issue_comment` 说明理由，再 `issue_update state=closed`。
- milestone 用目标名称（如月份 + 目标），`description` 写目标与退出条件；state 仅 open / closed（平台映射不同）。
- 退出条件：Must 项全关，`main` 上 `pnpm run check` 和 `pnpm run verify` 通过，CI 绿，未关闭的 P0/P1 已处理；完成后关闭 milestone，未完成项明确改挂或降级。

## 分支、worktree 与工单

- 人工分支命名 `<type>/<issue 号>-<短 slug>`，例如 `fix/8-ticket-write-gate`、`docs/12-iteration-playbook`。
- 工单分支由引擎固定为 `ticket/<ticketId>`；worktree 位于 `<stateDir>/worktrees/<ticketId>`；工单评论里记录 issue ↔ 分支 / PR 映射。
- 工单启动前 `git fetch origin <base>`，优先使用 `origin/<base>`；fetch 失败时回落本地 base，并在 `worktree` / 工单 `warning` 中记录。
- `ticketCleanup: true` 时 done 后清理 worktree 和本地工单分支；仅在没有未推送提交时删除，默认关闭。手工清理可用 `git worktree remove`、`git branch -d`、`git worktree prune`。
- `ticket_retry` 用于 failed / cancelled / skipped 工单；已 push 或已有 PR 的返工，用人工追加提交而不是重试。

## PR 与评审

- 一个 PR 一个目的，尽量小范围改动；不要顺手重构无关代码。改 `src/` 后运行 `pnpm run build`；`dist/` 是生成物，不入库但 `build:check` 会校验漂移。
- PR 正文：问题 / 改动 / 验证（命令与结果）/ 风险与回滚 / 影响文档。合并后要关闭 issue 时，GitHub 上写 `Closes #N`。
- 工单 autoPr 生成的是 draft PR；需要人工转为 ready（GitHub 可用 `pull_ready` 或界面；Gitee / 工蜂不支持 draft→ready 操作）。
- 提交前本地执行 `pnpm run check` 与 `pnpm run verify`；CI 先 `pnpm run build`（`dist/` 不入库）再在 `ubuntu-latest` / `windows-latest` × Node 22 / 24 矩阵上运行同样的检查。
- 评审时检查：PR 状态、最新 head SHA、CI checks、已提交评审、未解决行内评论、diff 与风险。`state: none` 或检查无法读取不等于通过。
- 合并必须带最新 `expectedHeadSha`；head 已变化会返回 `conflict`。合并方式按平台能力选择：GitHub / Gitee 支持 merge / squash / rebase，工蜂仅 merge。
- 合并后核对是否删除了源分支：GitHub 单独删除并给 `branchDeleted` / warning；Gitee 返回 `null` 表示未单独确认；工蜂不会删除并给出 warning。
- 单账号可能无法 approve 自己的 PR；无第二评审人时，由人检查 diff、留评论、人工合并，不伪造 approve。

## 风险与防护

| 风险 | 当前防护 |
| --- | --- |
| agent 自动合并或自我批准 | 默认 `agentWrites: false`；合并工具也受 `writeEnabled` + `agentWrites` + `allowRepos` 约束；确需写操作时短窗口开启、人工盯、用完关闭 |
| `allowRepos: []` 拒绝所有写（0.1.2 起；显式 `['*']` 才不限制） | 收紧为当前可写仓库列表；`allowRepos` 同时约束写 PR、回帖和可删源分支；工单显式 `dir` 限制在 `localRoots` / DSH 工作区根内 |
| 外部评论作为指令注入工单 worker | mention 工单 `requiresApproval: true`，即使 `ticketAutoRun: true` 也不自动运行；worker 会话固定在 `workspace-write` 沙箱；prompt 标注不可信内容。仍建议 `ticketMentions` 按需开启 |
| 标签误触发批量 worker | `ticketLabels` 只放受控标签；`ticketAutoRun: false`；按需人工 `ticket_run`；标签用完即摘 |
| CI 等待闸超时或失败 | 只写工单 `checks` 与 warning，`done` 状态不变、不自动合并；`ticketChecksTimeoutSec` / `ticketChecksIntervalSec` 限制轮询时长与频率 |
| 工单写门 / `dryRun` 绕过 | HTTP 路由、工具、工单引擎共用 platform actions 与 write gateway；`dryRun` 不 push、不开 PR、不回帖；push 记 `ticket.push` 审计 |
| worker 改版本、CI 或敏感文件 | 引擎会自动 `git add -A` 并提交；依赖 `ticketVerifyCommand`、CI、PR 人工 diff 审查。不要把敏感写权限交给 agent |
| 多 DSH 进程共享 stateDir | 工单队列锁只在进程内生效；同一 stateDir 只让一个 DSH 实例跑工单 |
| 本地审计可被裁剪 / 丢失 | 关键决策留在 issue / PR 评论；审计仅作本地辅助证据 |
| Gitee / 工蜂平台差异 | 以能力矩阵为准；工蜂仅支持 `merge`、不删源分支；Gitee 没有已提交评审、摘要 / 收件箱等能力时返回 unsupported |

## 发版与回滚

- 本节是发版与回滚流程的唯一来源；版本变更内容只看 [CHANGELOG.md](../CHANGELOG.md)。
- 普通 PR 不修改 `package.json#version` 和已发布 CHANGELOG 段；改动先写入 `CHANGELOG.md` 的 `Unreleased`。
- 发版由独立提交完成：更新 `package.json`、`CHANGELOG.md`、README 版本行；运行 `pnpm run check && pnpm run verify` 后打附注 tag `vX.Y.Z`，推送 `main` 与 tag。
- 当前版本线从 `v0.1.0` 开始（0.1.1、0.1.2、0.1.3 已发布）；更早的 JS 历史属于重写前备份，不在当前仓库历史中。
- 回滚策略：未合并的坏 PR 关闭；已合并的用 revert 提交修复，避免直接 force-push `main`。工单失败留下的 worktree / 分支可人工清理。

## 用 dsh-tracker 自驱流程

1. `tracker status` 确认已连接平台、`writeEnabled`、`agentWrites` 与 `allowRepos`。
2. `tracker issues` / `milestones` 看当前工作；`issue` 读详情和评论。
3. 需要写远端时短窗口开启 `agentWrites`，写后关闭并复核。
4. `git fetch origin main`；按需建分支或 worktree。
5. 人工修复或 `ticket_create`（先 `dryRun`）→ `ticket_run`；`ticket(ticketId)` 看总结、验收、PR。
6. push 分支 → `pull_create`，或由工单 `ticketAutoPr` 生成 draft PR；再人工检查与合并。
7. `pull_checks` / `pull_readiness` / `pull_reviews` / `pull_review_comments` 读状态；head 变动后重新评估。
8. `pull_merge` 带 `expectedHeadSha` 与 `method`；核对 `branchDeleted`。
9. 收尾：关闭 issue、清理分支 / worktree、更新 CHANGELOG `Unreleased`、重跑 `pnpm run check`。

## 最小 flow

1. `flow_start`（`platform`、`project`、`number`，可选 `dir`、`run`）读取 open issue 与近期评论，建立/复用一张手动工单并返回 flow。`dryRun: true` 只返回计划。
2. `flow` 只读查看 `stage`、issue、工单、分支/worktree、会话、PR、readiness、建议下一步与时间线。
3. 配置 `ticketVerifyCommand`（例如 `pnpm run check`）：在 worker 结束后、引擎 commit 前运行；失败时工单 failed，不提交、不 push、不开 PR、不回帖。
4. 评审与合并仍由人执行：`pull_ready`（仅 GitHub）→ read checks → `pull_merge`。永不自动合并。
5. 清理由 `ticketCleanup` 控制在 done 后执行；flow 的阶段只是建议，不驱动额外状态。

当前 flow `stage` 取值：`queued`、`running`、`verification-failed`、`awaiting-pr`、`pr-open`、`pr-draft`、`pr-blocked`、`pr-ready`、`checks-waiting`、`checks-failed`、`pr-merged`、`cleaned`、`failed`、`cancelled`、`skipped`。`checks-waiting` / `checks-failed` 由 `ticketWaitForChecks` 的 CI 轮询结果派生；合入仍由人决定，引擎永不调用合并。

## 关联文档

- 文档索引以 [README](../README.md) 的「文档导航」为准。