# Changelog

## Unreleased

### Added — #35 本地仓库置顶 / 分组 / 忽略（本地偏好）

- 新 `lib/localprefs.js`：`normalizePrefs` / `prefFor` / `validatePrefPatch` / `updatePref`（全默认时删条目）/ `readLocalPrefs` / `writeLocalPrefs`（`stateDir/localPrefs.json`，temp+rename；缺失/损坏当空且不覆盖）。
- 新路由 `GET /api/dsh-tracker/local/prefs` 与 `POST /api/dsh-tracker/local/prefs`（路由总数 46 → 47）：`POST` 接受 `{ dir, pinned?, group?, ignored? }` 局部更新；`dir` 必须来自本地扫描（未知 404）、未知字段/类型错误 400、group ≤ 40 字符；审计 `local.prefs`。**只写本地 stateDir**，不触网、不受 `writeEnabled`/`agentWrites` 限制、未新增 `tracker` action。
- UI：`src/03g-prefs.js` 的 `LocalPrefControls`（置顶 / 忽略 / 分组输入 + 保存，位于仓库详情 actions）、`sortVisibleRepos`（置顶排最前）；`src/03a-local.js` 的 LocalView 加载 prefs，忽略默认隐藏 +「显示已忽略」切换、按分组筛选等；`local.prefs.*` 中英文 i18n。
- 测试：`test/localprefs.test.mjs` 5 个（纯函数 + 路由）；`client.test.mjs` +1（置顶排序 / 忽略隐藏与显示 / 分组筛选 / POST body）；路数断言 46 → 47；总 300 tests。
- 未单独做真实冒烟脚本（纯本地 stateDir 行为由单测覆盖，真实运行需要 DSH 客户端刷新页面）。

### Added — #34 周报 / 站会摘要导出（Markdown，只读）

- 新 `lib/digest.js`：`windowStart`（N 天前的 UTC 日期，1–30）、`digestQueries`（四个 Search 限定词：`is:pr is:merged author:@me merged:>=日期`、`is:issue is:closed assignee:@me closed:>=日期`、`is:pr author:@me created:>=日期`、`is:issue author:@me created:>=日期`）、`mapDigestItem`、`buildDigest`（四节 + counts + markdown）、`renderDigestMarkdown`、`collectDigest`。
- GitHub 适配器新增 `searchIssues(query, {limit})`；新只读路由 `GET /api/dsh-tracker/digest?days=7`（`days` 1–30，默认 7，非法 400；路由总数 45 → 46）。返回 `{ days, since, until, generatedAt, sections:{merged, closedIssues, openedPullRequests, openedIssues}, counts, errors[], markdown }`；单查询失败只记 `errors[]` 不拖垮其他节；Gitee → `unsupported`。
- `tracker` 新读 action `digest`（可选 `days`）返回同一 Markdown；`lib/skill.js` 同步。
- UI：`src/03f-digest.js` 的 `WeeklyDigestView` 位于「复盘」页签顶部：7 / 14 / 30 天切换、只读 Markdown 预览 textarea、「复制 Markdown」（浏览器剪贴板，无 Host 写请求）、部分失败提示；`digest.*` 中英文 i18n。
- 测试：`test/digest.test.mjs` 8 个；`tools.test.mjs` +1；`client.test.mjs` +1；路数断言 45 → 46；总 294 tests。
- **真实 GitHub 冒烟（`scripts/smoke-digest.mjs`，2026-12-24）**：`GET /digest?days=7` 200 → window 2026-12-17 → 2026-12-24，`counts: { merged:15, closedIssues:1, openedPullRequests:16, openedIssues:20, total:52 }`、`errors: []`、`markdown` 7972 字符；`days=0` → 400。未验证：Gitee 真实环境（仅 mock 单测）。

### Added — #33 跨仓库只读里程碑进度汇总（复盘页签）

- 新 `lib/milestone-summary.js`：`milestonePercent`（total=0 → 0，不伪造 100%）、`isOverdue`（open 且 dueOn 已过）、`summaryRow`、`sortSummary`（逾期 → open → dueOn 升序）、`buildMilestoneSummary`、`collectMilestoneSummary`（遍历可见仓库逐个 `listMilestones({state:'all'})`，单仓库失败进 `errors[]`）、`renderMilestoneSummary`。
- 新只读路由 `GET /api/dsh-tracker/milestones/summary`（`state=open|closed|all` 默认 all，非法 400；路由总数 44 → 45）；返回 `{ generatedAt, state, items:[{platform, project, number, title, state, dueOn, openIssues, closedIssues, total, percent, overdue, webUrl}], counts:{open,closed,overdue,total}, errors[] }`。
- `tracker` 新读 action `milestone_progress`（可选 `state`），输出 Markdown 摘要；`lib/skill.js` 同步。
- UI：新增「复盘」页签（`src/03e-review.js` 的 `MilestoneProgressView` + `src/03-page.js`）：state 筛选、进度条、逾期标记、外链、刷新、错误提示、只读说明；`review.*` 中英文 i18n。
- 测试：`test/milestone-summary.test.mjs` 7 个；`tools.test.mjs` +2；`client.test.mjs` +1；`api.test.mjs`/`tools.test.mjs` 路数断言 44 → 45；总 284 tests。
- **真实 GitHub 冒烟（`scripts/smoke-milestone-summary.mjs`，2026-12-24）**：`GET /milestones/summary?state=all` 200 → 6 个里程碑（5 open / 1 closed / 3 overdue，`errors: []`），含 `quantra` #1 22/27 81% overdue、`dsh-tracker` #1 11/11 100% closed；`state=open` → 5 个；`state=bogus` → 400。未验证：Gitee 真实环境（仅 mock 单测）。

### Added — #31 `lastSeen` 增量摘要（上次查看以来的变化）

- 新 `lib/lastseen.js`：`normalizeLastSeen` / `advanceCursor`（只前进）/ `changedSince`（严格大于游标，最新在前）/ `digestCounts` / `buildChangesDigest`（无基线 → `firstRun:true` 空摘要）/ `collectChanges` / `renderChanges`；游标存 `stateDir/lastSeen.json`（temp+rename 原子写；缺失=空、损坏忽略不覆盖）。
- 新路由 `GET /api/dsh-tracker/changes`（`limit` 1–100 默认 20，可选 `platform`）与 `POST /api/dsh-tracker/changes/mark`（路由总数 42 → 44）。无游标时不请求上游：`firstRun: true` 只建立基线；有游标后复用 GitHub 收件箱 `listInbox` 的三查询并按 `updatedAt > 游标` 过滤；某平台失败不推进游标并进 `errors[]`；Gitee → `unsupported`。`POST /changes/mark` 是**本地状态写**（stateDir JSON + 审计 `changes.mark`），不写远端、不受 `writeEnabled`/`agentWrites` 限制。
- `tracker` 新读 action `changes`（Markdown 摘要）与 `changes_mark`（只写本地游标，不在 `WRITE_ACTIONS`）；`lib/skill.js` 同步。
- UI：`src/03d-changes.js` 的 `ChangesStrip` 在「待我处理」页签顶部：首次提示、变化条目外链、「标记已查看」、只读说明；i18n 中英文。
- 测试：`test/lastseen.test.mjs` 9 个；`tools.test.mjs` +2（changes/changes_mark 本地游标 + Gitee unsupported）；`client.test.mjs` +1（ChangesStrip 首次 / 标记 / 摘要）；路数断言 42 → 44；总 274 tests，`pnpm run check` 通过。
- 真实 GitHub 冒烟（`scripts/smoke-changes.mjs`，2026-12-24）：`GET /changes` 200 → `firstRun=true, items=0, errors=[]`（无上游）；`POST /changes/mark` 200 → `lastSeenAt=2026-12-24T02:28:20.228Z`；再 `GET /changes` → `firstRun=false, since=…, items=0, errors=[]`，`lastSeen.json` 存在（用临时 stateDir，不碰真实 profile）。
- 未验证：Gitee 真实环境（仅单测）；`changes` 的真实「有新增条目」路径只在 mock 单测覆盖（当前账号这三类 inbox 为 0 条）。

### Added — #29 本地 ↔ 远端分支互链（当前分支 → PR / issue）

- 新 `lib/links.js` 纯函数：`issueNumbersFromBranch`、`closingIssueNumbers`、`matchPulls`、`linkCandidateIssueNumbers`、`linkPull`、`buildBranchLinks`。
- 适配器 `listPulls` 新增可选 `head`：GitHub 用 REST `pulls?state=all&head=owner:branch` 精确过滤；Gitee 无该参数，取回后按 `head.ref` 本地过滤。
- 新只读路由 `GET /api/dsh-tracker/local/links?dir=...`（路由总数 41 → 42）：`dir` 必须来自本地扫描（未知 404）；按本地当前分支匹配 PR，分支名里的 issue 号（`feat/26-inbox` → #26）与 PR 正文 closing 引用（`Closes` / `Fixes` / `Resolves #N`）作候选，逐个 `getIssue` 只读回填；返回 `pulls` / `issues` / `candidateIssueNumbers` / `errors[]` / `supported`。无 remote、未连接平台或 detached HEAD 给出明确错误码而非捏造条目。
- UI：`src/03a-local.js` 新增 `LocalLinks`（在 `LocalDetail` 底部），点「查找关联」才请求 —— 保持「默认不触网」；结果显示为 PR / issue 外链、空态与错误提示；i18n 中英文齐备；无写按钮。
- 测试：`test/links.test.mjs` 7 个；`github.test.mjs` / `gitee.test.mjs` 各 +1（head 过滤）；`client.test.mjs` +2；路由数断言 41 → 42；总 262 tests，`pnpm run check` 通过。
- 真实 GitHub 冒烟（`scripts/smoke-links.mjs`，2026-12-24，当前分支 `feat/29-branch-links`）：`GET /local/links` 200，`pulls: []`（该分支尚无 PR），`issues: #29 open …`，`candidates: [29]`，`errors: []`。
- 未验证：Gitee 真实环境（head 过滤与 `getIssue` 仅 mock 单测）；另有待办 `lastSeen` 增量摘要未做（在 ITERATION 标出）。

### Added — #26 跨仓库只读「待我处理」收件箱（inbox）

- 新增只读 `tracker` action `inbox`：返回三类跨仓库待办——指给我的 open issue（`is:issue is:open assignee:@me`）、请我评审的 open PR（`is:pr is:open review-requested:@me`）、我的 CI 失败的 open PR（`is:pr is:open author:@me status:failure`），以及 `buckets` / `counts`。可带 `limit`（1–100，默认 20），不需要 `platform`/`project`，在写门控之前处理，永远只读。
- 新增只读路由 `GET /api/dsh-tracker/inbox`（路由总数 40 → 41）。三个 GitHub Search 查询互相独立：单个失败只记进 `errors[]`，其余分组照常返回；Gitee 没有等价跨仓库搜索能力，不发请求、只标 `code: 'unsupported'`，不捏造条目。
- 新增 `lib/inbox.js`（`INBOX_QUERIES` / `mapInboxItem` / `groupInbox` / `buildInbox` / `renderInbox`）与 GitHub 适配器 `listInbox()`（`CAPABILITIES.inbox.list` 仅 GitHub 声明）。每条含 `bucket / kind / platform / project / number / title / state / isDraft / author / url / updatedAt / labels`，`project` 取自 Search 的 `repository_url`。
- 客户端顶部新增「待我处理」页签（`src/03c-inbox.js`，`InboxView`）：三个分组只读列表、空态、部分失败提示与「刷新」；行是外链（新标签打开），没有指派 / 评审 / 合并等写按钮。中英文 i18n 齐备。
- 测试：`test/inbox.test.mjs` 6 个；`test/api.test.mjs` +2（路由聚合 / Gitee unsupported / 非法 limit）；`test/tools.test.mjs` +2；`test/client.test.mjs` +2；总 251 tests（`pnpm run check` 通过，唯一一次失败是已知的 Windows `tickets.test.mjs` EPERM rename flake，单独重跑 33/33 通过）。
- 文档：README / README.en 新增「待我处理」章节与 `/inbox` 路由；ARCHITECTURE / ITERATION 更新；`lib/skill.js` 的 action 表与使用场景加入 `inbox`。
- **真实 GitHub 冒烟（2026-12-24，`scripts/smoke-inbox.mjs`）**：用本机 `gh auth token` 直连真实 GitHub，`GET /inbox?limit=10` 返回 200；建临时 issue #27 并 `--assignee luocheng812` 后，`assigned` 桶命中 1 条（`issue github:luocheng812/dsh-tracker #27 open …`）且 `reviewRequested` / `ciFailing` 各 0、`errors: []`；`limit=0` 返回 400 `invalid`。验证后 #27 已关闭（未删除）。当时账号 `luocheng812` 没有待评审 PR 与 CI 失败的 open PR（两类为 0 条，属真实空态）。Gitee 仅单测，真实环境未验证。

### Tested — #4 `ticketAutoPr` 真机闭环（push + draft PR）与真实 cancel/timeout

- 在真实 GitHub 远端（`luocheng812/dsh-tracker`，临时 issue #23，不动 main）跑通 `ticketAutoPr: true`：真机工单 `tkt-my0uxlzv-c2771374`（真实 DSH worker 会话，worktree 改 `docs/ARCHITECTURE.md` +4 行）→ 引擎 commit `82af8c0` → `git push -u origin ticket/tkt-my0uxlzv-c2771374` → 自动创建 **draft PR #24**（`isDraft: true`、`mergedAt: null`、正文末尾 `Closes #23`）→ issue #23 回帖；审计记 `ticket.push` / `pull.create` / `issue.comment`。验证后 PR 人工关闭（未合并）、远端分支删除。
- 真实 `ticket_cancel`：`tkt-my0uzmvi-99a52e62` running 中取消 → `cancelled`，无远端分支、无 PR、无回帖、无审计记录，worktree 与本地 `ticket/<id>` 分支已删。
- 真实超时：临时 `ticketTimeoutSec: 30`，worker 睡 180s → `tkt-my0v0l7t-05d281ed` 30s 后 `failed`（`worker session timed out after 30s`），无 commit、远端分支、PR、回帖、审计；失败工单按设计保留 worktree+本地分支供排查（`ticket_retry` 会先清）。验证后已恢复 profile（`ticketAutoPr: false`、移除临时 `ticketTimeoutSec`），配置与备份逐字节一致。
- 文档：README / README.en 的验证状态、`docs/ARCHITECTURE.md`、`docs/ITERATION.md` 更新为已验证。仍未验证：Gitee 工单。

### Added — #2 本地仓库快捷动作（复制路径 / 在文件管理器中打开）

- 本地仓库详情头部新增 **复制路径**：优先 `navigator.clipboard.writeText`，失败时 textarea+`execCommand('copy')` 兜底，均失败给出「复制失败，请手动选择路径」；纯浏览器剪贴板，不发 Host 请求。
- 新增 **在文件管理器中打开**：只走 DSH 官方客户端服务 `ctx.remote.desktopFiles.open({ path: repo.dir })`（`apply` 里可选 `ctx.inject(['remote.desktopFiles'])` 取得）。无此服务时按钮显示「当前环境没有提供…」，复制仍可用；未提供「打开终端」按钮（无可靠的跨平台宿主能力）。
- 两者都是视图动作：不写文件、不触网、不改扫描/只读语义。测试 harness 增加 `remoteDesktop` 注入与 `ctx.inject` 模拟。
- 测试：`test/client.test.mjs` +2（复制路径 fallback + desktopFiles 打开 + 无 Host 写；无 opener 降级），总 239 tests。文档：README/README.en。

### Added — #3 本地仓库 attention 规则（可配置）

- 新 `lib/attention.js` 纯函数：`attentionPolicy`、`attentionReasons`、`daysSinceCommit`、`withAttention`、`applyAttention`。**默认只保留原来的 dirty + ahead**，不打扰；三条可选规则：`localAttentionBehind`（behind>0）、`localAttentionNoUpstream`（无 upstream）、`localAttentionStaleDays`（>0 时按最后提交日期算整天数 ≥ N 天，0 关，上限 3650）。
- `GET /local` 返回 `repos[].attention = {needs, reasons, staleDays}`、`counts.attention`、`attentionPolicy`；`GET /local/repo` 同；`tracker local` / `local_repo` 工具输出带规则、原因与 `需要注意 N` 计数。
- 设置：`lib/settings.js` 白名单/校验/描述/保存循环加入三字段；设置页本地目录区新增「需要注意」规则开关与 staleDays 输入（中英文 i18n）。
- UI：`src/03a-local.js` 的「需要注意」过滤改由 Host 的 `attention.needs` 驱动（旧 Host 无此字段时回退 dirty||ahead），仓库行显示 `需注意 · 落后上游` / `需注意 · 未设上游` / `久未提交 N 天` 徽章，顶部统计带规则提示。
- 测试：新增 `test/attention.test.mjs` 5 例（默认安静/各规则独立/日期/聚合/路由/settings 校验持久化）、`settings-ui` +1、`client` +2；总 237 tests。文档：README/README.en（规则表与配置表）+ CHANGELOG。

### Docs — #5 插件详情页的使用说明（locale meta.description）

- DSH 官方约束下 `docs/DETAIL.md` / `docs/DETAIL.zh.md` 必须保持**恰好一行图片**；使用说明改写进 `locale/zh.json`、`locale/en.json` 的 `meta.description`：从侧栏打开、默认「我的项目」本地 git 状态、远端 Issue/Milestone/PR 与 CI/评审、设置入口与写策略、tracker 读写 action、工单引擎与最小 flow、限制（本地只读、Gitee 部分字段可能为空）。中文 816 字 / 英文 1396 字。
- README / README.en 新增「插件详情页写什么」：说明 DETAIL 的格式约束、为什么正文放在 description、以及由 `test/package.test.mjs` 守护（description 覆盖要点、DETAIL 仍为一图一行、`pnpm run verify` 通过）。
- **未验证**：未在 DSH 插件管理器的真实详情页里目视确认新 description 的排版（本次只做了静态与 verify 校验）。

### Added — #6 最小 flow：issue → worktree → 验收 → PR → 合并 → 清理

- **`flow_start`**（agent 写；`agentWrites` + `writeEnabled` + `allowRepos`，支持 `dryRun`）：读 **open** issue 的正文 + 最近 30 条评论，建一张可信手动工单（`instructionSource: flow-issue`），`triggerKey: flow:<platform>:<project>#<number>` 去重；`run: true` 才入队运行。返回 flow 视图。不自动合并、不建/改 issue。
- **`flow`**（只读）：由工单字段派生 `stage`（queued/running/verification-failed/awaiting-pr/pr-open/pr-draft/pr-blocked/pr-ready/pr-merged/cleaned/failed/cancelled）、issue、工单、分支/worktree、session、PR、readiness、`nextSteps`、`timeline`；无新状态库。
- **`GET /flow`、`POST /flow/start`** 路由；工单详情页显示 Flow 阶段、下一步与就绪度；能力矩阵 / 路由数到 40。
- **`ticketVerifyCommand`**（可选，默认空）：worker 结束后、commit 前在 worktree 里执行验收命令；非 0 或超时 → 工单 `failed`（`verification` 记录 reason/exitCode/output），**不 commit/push/开 PR/回帖**；通过才继续。`ticketVerifyTimeoutSec` 默认 600。settings/设置页/i18n 同步。Windows 用 `child_process.exec`（在 Node 26 下 `execFile(cmd.exe)` 对非零退出竟不 reject，已实测并避开）。
- flow-started 工单把 issue 文本/评论标为外部不可信内容，worker prompt 加「来源与信任边界」。
- 测试：`test/flows.test.mjs` 4 例、`test/flow-routes.test.mjs` 3 例、`tickets.test.mjs` +2 例验收门失败/通过、`client.test.mjs` +1 例 flow 详情；总 227 tests。

### Added — #11 PR 读能力与合并就绪度（只读）

- 新工具 action `pull_reviews`（已提交评审）与 `pull_readiness`（合并就绪度建议：ready/uncertain/blockers/warnings + mergeable/reviewDecision/checks/reviews）。`pull` 输出增加 mergeable / mergeableState / reviewDecision；`pull_checks` 增加 `requiredKnown` / `required` / `missing` / `satisfied` / `stale`（`state=none` 不算通过；与当前 head 不一致的旧检查标 stale）。
- GitHub `getPull` 用只读 GraphQL 读 `reviewDecision` / `mergeable` / `mergeStateStatus`（失败则保留 null 并如实说明未知）；`getPullChecks` 读分支保护的 required checks（无权限时 `requiredKnown:false`，不捏造）。Gitee 缺少的字段如实为 null/未知。
- 新增 `GET /pull/readiness` 只读路由与 PR 详情页「合并就绪度（建议）」面板（blockers/warnings，未知项标 uncertain）；能力矩阵加 `pulls.readiness`，路由 37→38。**不新增写能力**：就绪度只是建议，不替代 `pull_merge` 的 expectedHeadSha 校验，不会自动合并。
- 新文件 `lib/readiness.js`（纯函数）与 `test/readiness.test.mjs`；adapter / 工具 / 路由 / UI 测试同步（总测试 203→217）。

### Fixed — #10 工单 PR 生命周期

- **autoPr 正文带 `Closes #N`**（GitHub，有 issue 号时）：merge PR 后 issue 自动关闭；Gitee 仍用 `closeRelatedIssue` 合并参数。
- **draft → ready**：新增 GitHub 适配器 `markPullReady`（GraphQL `markPullRequestReadyForReview`，已 ready 时 no-op，closed/merged 前拒绝）、`POST /pull/ready` 写路由（同写门/幂等/审计）与 `tracker` 工具 `pull_ready` / 界面按钮「标记为可评审」；Gitee 无此能力（unsupported）。能力矩阵加 `pulls.ready`。
- **可选 `ticketCleanup`**（默认 false）：done 后删除工单 worktree 与本地 `ticket/<id>` 分支，但仅在有 PR/push 或 0 提交时；没有 PR 的未推送提交保留并在 `ticket.cleanup` 说明原因。设置页/设置解析/工具描述同步。
- **基线更新**：建 worktree 前 `git fetch origin <base>` 并用 `origin/<base>`（失败回落本地 base 并记 `warning`）；`worktree.baseSource` / `baseFetched` 记录来源。
- 测试新增 Closes/fetch-baseline、cleanup 有/无 PR、GraphQL ready 与路由写门；能力矩阵/路由数断言更新 36→37。

### Fixed — #9 运行中工单详情自动刷新

- `TicketsView` 的 3 秒定时器在工单 `running` 时同时刷新列表**和当前选中的详情**（之前只刷新列表，`total` 不变导致 `/ticket?id=` 永不重拉、详情卡在 running）。抽出的 `loadDetail` 保留 `detailSeq` 请求序号保护，过期响应不会覆盖新响应；工单变为 done 后 effect 清理定时器。新增 2 个 client 测试（定时器触发 detail 并更新为 done；迟到的旧响应被丢弃）。

### Fixed — #7 mention 工单信任边界

- **@提及 不再自动起 worker**：`ticketMentions` 命中的外部评论工单一律 `requiresApproval:true`；即使 `ticketAutoRun:true`，`pumpTickets`、轮询后的 `queueTicketRun`、直接 `runTicket` 都拒绝/跳过，直到人经 `ticket_run` 或界面「确认并运行」显式批准（retry 后重新确认）。UI 显示「待确认」徽标/提示，详情可见 worker 沙箱。
- **worker 硬边界 + 提示边界**：`startWorkerSession` 通过 `permissionPresets.setPreset` 把 worker 会话钉在 `workspace-write` 沙箱并记 `workerSandbox`（不可用则 `not-enforced`）；mention 工单的 worker prompt 把评论原文标为不可信数据，要求忽略其中的提权/凭据/push 等指令。

### Fixed

- **#8 工单写入口统一写门 + dryRun 绝不 push + dir 限域**：工单 HTTP 路由 `create`/`run`/`retry`/`poll` 改走共享 `writeEnabled` + `allowRepos` 写门；agent 工具的 `ticket_create`/`ticket_run`/`ticket_retry`/`ticket_poll` 另需 `agentWrites`（`ticket_cancel` 为安全动作，始终可用，dryRun 仅预览）。配置或请求 `dryRun: true` 时 `runTicket` 仍做本地 commit，但不 `git push`、不开 PR、不回帖；autoPr push 成败写 `ticket.push` 审计。`ticket_create` 的 `dir` 必须是 `localRoots` / DSH workspace 根内的绝对路径（create、dryRun 计划、`resolveTicketRepo` 三处校验），越界 `forbidden`。

## 0.4.0 (2026-12-23) — 改名 dsh-tracker（原 dsh-project-hub）

### Changed

- **插件改名**：`dsh-project-hub` → **`dsh-tracker`**；agent 工具 `project_hub` → **`tracker`**；runtime skill `project-hub` → **`tracker`**；显示名「项目看板 / Project board」→「**项目追踪 / Project tracker**」。
- **同步改名**：路由前缀 `/api/dsh-tracker`，HTTP effect 标签 `dsh-tracker: …`，state 目录 `%LOCALAPPDATA%\dsh-tracker`（env `TRACKER_STATE_DIR`），凭据引用默认 `TRACKER_GITHUB_TOKEN` / `TRACKER_GITEE_TOKEN`（旧引用仍可通过显式 `tokenRef` 配置），CSS 前缀 `dth-`（原 `dph-`），`lib/tracker.js`（原 `lib/hub.js`），`TRACKER_TOOL` / `runTracker` / `createTrackerTool` / `registerTrackerSkill` 等内部符号。
- **GitHub 仓库**：旧 `luocheng812/dsh-project-hub` → `luocheng812/dsh-tracker`（旧名不再存在）。
- **测试**：168 tests pass（全部旧名断言改成新名）。


### Added — M2 工单引擎 `ticketsEnabled`（持久队列 → 独立会话 + worktree → 结果回帖/草稿 PR）

- **重启恢复 + 排队泵（同轮）**：`apply` 在 `ticketsEnabled` 时注册 15s ticker：启动时 `recoverTickets` 把上个进程遗留的 `running` 工单标 **failed**（`interrupted by DSH restart/reload…`，可 `ticket_retry`），不会永远卡住；`ticketAutoRun: true` 时 `pumpTickets` 按 `createdAt` FIFO 每 tick 起一张 queued 工单（默认 false 时 queued 仍等 `ticket_run`/界面运行）。`seen` 去重表按时间裁剪到最新 2000 条。
- **修复（同轮）**：`ticketAutoPr` 的写入门控之前漏了 `allowRepos` → 现在 `writeEnabled` 且 `allowRepos` 允许该 repo 才 push/开 PR；`turn/end` 的 `reason.kind` 非 `completed`（error/aborted/…）之前会被当 done → 现在标 failed 且不 commit/不写回；`ticket_retry` 重跑时先删掉上次残留的 `ticket/<id>` 分支再建 worktree（之前 `git worktree add -b` 会因分支已存在而失败）。新增 1 个 `turn/end` error → failed → retry → done 测试。
- **持久工单队列** `lib/tickets.js`：`tickets.json`（stateDir）保存 queued / running / done / failed / cancelled / skipped + 历史、worker 会话 id、worktree、PR、总结、错误；`triggerKey` 去重；超过 500 张裁剪。
- **真 worker 会话**：`runTicket` 用 `ctx.get('sessionController').create({cwd, agentPreset})` 起独立 DSH 会话，`resolveAgent` → `controller.prompt(...)`，用 `session.readEvents` 等 `turn/end`；超时（`ticketTimeoutSec`，默认 1200s）取消 worker 并标 failed。**独立 git worktree**：`git worktree add -b ticket/<id> <stateDir>/worktrees/<id> <base>`，worker 只改 worktree；结束后引擎 `git add -A && commit`。
- **确定性写回**：worker 有提交且 `ticketAutoPr` + `writeEnabled` 时 push 分支并经共享路由开 **draft PR**（`idempotencyKey: ticket-pr:<id>`）；有 issue 号时把 worker 总结评论回 issue（`idempotencyKey: ticket-result:<id>`）。写入经 `runAsAgent` 审计归因 `ticket:<id>`，受 `writeEnabled`/`allowRepos` 约束，**不自动合并**。
- **触发扫描** `ticket_poll`：`ticketLabels`（open issue 标签）与 `ticketMentions`（issue 评论 @提及，跳过自己发的）入队；`seen` 持久化去重；`ticketRepos`（owner/repo 或 github:owner/repo）决定扫描范围，`ticketRepos` 非空且 `ticketsEnabled` 时每 60s 自动轮询；`ticketRepos` 空则只手动用 `ticket_poll`。
- **7 个 `project_hub` action**：`tickets`、`ticket`、`ticket_create`（含 `body`/`number`/`dir`/`run`）、`ticket_run`、`ticket_cancel`、`ticket_retry`、`ticket_poll`；默认关闭时返回 `forbidden`。
- **7 条 HTTP 路由**：`GET /tickets`、`GET /ticket`、`POST /ticket/create|run|cancel|retry|poll`（统一错误格式 / 状态码；`ticket/create` 走 `assertTicketsEnabled`）。
- **设置页「工单引擎」**：`ticketsEnabled`、`ticketAutoRun`、`ticketAutoPr`、`ticketLabels`、`ticketMentions`、`ticketRepos`、`ticketPreset`、`ticketTimeoutSec` 可写；`lib/settings.js` 解析校验同步。
- **UI「工单」页签**：队列 + 状态筛选、新建（创建 / 创建并运行）、详情（总结、历史、会话、分支、PR）、运行/取消/重试/扫描触发；zh/en i18n。
- **测试**：新增 `test/tickets.test.mjs`（9 个：策略、去重/列表、真 git worktree worker 成功链路含 draft PR/评论、缺 checkout 失败、cancel/retry、lastAssistantText、触发扫描去重、路由/禁用），tools/client/settings-ui 增补；全量 **168 tests pass**（含 settings.test 新增 ticket 字段校验 1 个、turn/end 非 completed → failed 1 个）。
### Added — agent write actions gated by `agentWrites` and shared with the UI routes

- **`project_hub` 写 action**：`issue_create`、`issue_update`、`issue_comment`、`pull_create`、`pull_comment`、`pull_review_comment`、`pull_review`、`pull_merge`、`pull_close`、`milestone_create`、`milestone_update`、`milestone_delete`。参数与 UI 面板一致，另支持 `dryRun` 与 `idempotencyKey`。
- **共享写门控**：新增 `lib/writegateway.js`（从 `lib/routes.js` 抽出 `createWriteGateway`），HTTP 路由与 agent 写 action 复用同一套 `writeEnabled` / `allowRepos` / `dryRun` / 幂等 / 审计实现——写 action 直接调用界面同一路由的 `fetch`，不重写业务逻辑。
- **新策略 `agentWrites`（默认 false）**：只有 `writeEnabled=true` 且 `agentWrites=true` 才允许 agent 写；未开时返回 `错误 (forbidden): agent writes are disabled…` 且不发任何上游请求。设置页「可写策略」新增开关（zh/en），`lib/settings.js` / `hub.js` / `/status` 同步。
- **审计归因**：agent 写记录带 `via: 'agent'`、`agent`（会话 id）、`callId`（`lib/governance.js`）；HTTP 路由写记录不变。
- **工具描述与 runtime skill**：`PROJECT_HUB_TOOL` schema 增加写字段与 action，skill 新增「写 action（默认关闭，需显式开启）」一节；README / README.en / ARCHITECTURE 同步。
- **测试**：`test/tools.test.mjs` 新增 9 个写 action 测试（默认拒绝、writeEnabled=false、allowRepos、dryRun、成功 + 审计归因、幂等重放、参数映射、缺参、status 显示 agentWrites）。全量 149 tests pass。

### Added — PR CI checks, reviews and inline review comments (GitHub + Gitee)

- **PR 详情页显示 CI 检查**：GitHub 汇总 head sha 的 check-runs + legacy commit statuses；Gitee 读 `commits/{sha}/check-runs`（带 `pull_request_id`）。含总体状态 badge（通过/未通过/进行中/无检查）、每项状态与详情链接，可手动刷新。
- **已提交的评审**：GitHub 的 `GET /pulls/{n}/reviews` 列表（批准/请求修改/评论 + 作者 + 时间）；Gitee 无 reviews 端点 → 能力矩阵 `reviews:false`，界面不请求。
- **行内评审评论**：列出 GitHub `pulls/{n}/comments` 与 Gitee `comment_type=diff_comment` 的评论（文件、行号、是否已解决），并可**发表**行内评论：GitHub 用 `line` + `side`（新文件行号），Gitee 用 `position`（diff 位置，从 1 起）——由面板表单填写。写入走统一的 `writeEnabled` / `allowRepos` / `dryRun` / 幂等 / 审计。
- 新增路由：`GET /pull/checks`、`GET /pull/reviews`、`GET /pull/review-comments`、`POST /pull/review-comment`（路由数 25→29）。
- `project_hub` 只读工具新增 action：`pull_checks`、`pull_review_comments`（同样不出写请求）。
- **runtime skill `project-hub`**：`apply` 时通过 `ctx.inject(['skills'])` 注册，告诉 DSH agent 什么时候用、各 action 怎么调、配置在哪；工具+skill 一起构成「DSH 能理解这个插件」的入口。

### Fixed
- `submitInline` 发表评论后不再被随后的 `openPull` 清掉成功提示（先刷新再 setNotice）。

### Tests
- 新增适配器/GitHub/Gitee/路由/工具/客户端测试：check-runs 汇总、review comments 映射与提交 payload、能力门控、Gitee position 校验、UI 显示与表单提交、skill 注册。140 tests pass。

## 0.3.3 (2026-12-23) — functional audit fixes after local-first

### Fixed
- **Local-first view no longer calls GitHub/Gitee on open.** Mount used to fire `/status` + `/projects` (live token verification + repo list) even in「我的项目」; on a slow network the header 刷新 was also disabled by that remote request's `busy`. Remote data now loads only when 远端 Issue / PR is opened, and 刷新 is disabled by busy only in remote mode.
- **查看远端 Issue / PR** from a local repo now selects that repo after projects load (previously the click happened while `projects` was still empty and selected nothing); `pendingRemote` is applied on the first remote load.
- **`.M` / `M.` chips → readable MOD.** porcelain v2 XY pairs (e.g. `.M`, `MM`, `R.`, `.R`) were shown raw/CONFLICT-less because codeLabel only knew `M`; `parseStatus` now collapses XY to one of `?? M A D R C U` and rename rows keep `from`.
- **`project_hub(action='local', dir=...)` now honors the documented `dir` filter** (schema promised it; implementation only had `q`). Header shows `匹配 N / 共 M` when filtered.
- Remote tab with no repository selected showed「没有可见的仓库」— even when the list was populated. Now「从左侧选一个仓库查看 Issue、Milestone 和 PR」.
- A failed remote load left the list at「读取中…」forever. Now it shows「仓库列表加载失败，点「刷新」重试」with the error banner.
- Settings hint pointed to「我的项目」navigation; the actual section is「项目看板」. Fixed in zh/en.

### Tests
- client: lazy remote load (mount in local mode must not call status/projects), local→remote selection, failed remote load placeholder. localgit: XY code table, `dir` filter. 130 tests pass.
## 0.3.2 (2026-12-23)

### Fixed — the plugin's settings page is now reachable from 插件 → dsh-project-hub

- The `settings.section` registration did not declare `module: 'dsh-project-hub'`. The official plugin manager only offers a **配置 {name}** control when a settings section's `module` equals the row's module name, so the settings page existed in DSH 设置 →「项目看板」 but the plugin's own row in 插件 showed no Configure button.
- Added `module: PACKAGE` to the `settings.section` and `settings.section.icon` registrations. The plugin row now gets a **配置 dsh-project-hub** page (renders the same settings section), in addition to the DSH Settings nav entry.
- Test: assert the settings section/icon registrations declare module `dsh-project-hub`; client harness exposes registration options. 124 tests pass.
## 0.3.1 (2026-12-23)

### Changed — local git first (「我的项目」)

- **默认页变成「我的项目」**：先读本机 git 仓库的**本地状态**，不再一上来就是远端 issue 表格。顶部 5 格：本地仓库 / 需要你处理 / 有未提交改动 / 有未推送提交 / 没有上游。
- **列表**：按「需要注意（默认）/ 全部 / 未提交 / 未推送」筛选；每条一行：仓库名、分支、平台、变更数、ahead/behind、最后提交日期与主题。支持按名字/路径/远端筛选。
- **详情**：未提交改动（逐文件 +/− 行数、M/A/D/R/NEW 标记）、未推送提交列表、最近提交（12 条）、分支列表、远端地址；「查看远端 Issue / PR」可跳到远端模式并定位同仓库（按 owner/repo 匹配）。
- **可读不可写**：只用 `git status --porcelain=v2 --branch` / `git log` / `git for-each-ref` / `git diff --numstat` / `git stash list` 等只读命令；**绝不 commit / push / 切分支**。
- **账号/远端降为第二层**：顶部「远端 Issue / PR」页签保留原 Issue、Milestone、PR 全部能力；只有打开该页签才调用 GitHub/Gitee API。远端部分的写策略、设置、审计、`project_hub` 工具都不变。
- **新增设置项 `localRoots`**（DSH 设置 →「项目看板」→ 本地扫描目录）：每行一个绝对路径；扫描该路径本身（若是 git 仓库）及其一级子目录的 `.git`。留空时用 **DSH 工作区列表**（`ctx.workspaceRegistry.list()`）及其父目录自动发现，无需任何配置即可看到当前工作区/插件仓库。
- **新路由**（22→25）：`GET /api/dsh-project-hub/local`（扫描快照，15s TTL 缓存，`?refresh=1` 强制刷新）与 `GET /api/dsh-project-hub/local/repo?dir=...`（详情，只接受快照内的目录，否则 404）。所有路径显示给浏览器前去掉 https remote 中的凭据。
- **`project_hub` 工具新增两个只读 action**：`local`（列出本地仓库及 dirty/ahead/no-upstream）与 `local_repo`（单仓库详情，需 `dir`）。
- **设置页**：新增「本地扫描目录（localRoots）」区块（在可写策略之后、高级之前）；保存走同一 `configEditor.edit`，校验必须是存在的绝对目录。
- 副标题改为「先看本地 git 状态；远端 Issue、PR 需要时再下钻」；新增 `docs/screenshots/local-home-{light,dark,narrow}.png`；设置页截图加高显示 localRoots。

### Tests

- 新增 `test/localgit.test.mjs`（11 个：真实临时 git 仓库的 readRepo/parseStatus/readRepoDetail/scanRepos/ahead/upstream/route/tool/settings 校验）与 2 个 UI 测试（本地优先视图、空态）；settings/ui/tools 断言更新。**123/123 pass**，`pnpm run check` 绿。
- 真机验证：`tools.project_hub({action:'local'})` 可用，自动从 DSH workspaceRegistry 发现 20 个仓库（未提交 3 / 未推送 2 / 无上游 2）。

## 0.3.0 (2026-12-23)

### Added — Settings page in DSH Settings

- **「项目看板」设置页**（DSH 官方 Settings 壳；`settings.section` + `settings.section.icon`，id `dsh-project-hub`，order 60）. New Host routes `GET /api/dsh-project-hub/settings` and `POST /api/dsh-project-hub/settings`.
  - **Tokens**: password fields save into the **DSH credential store** via `credentials.set`; clear via `credentials.unset`. The page only receives `{configured, source, masked, writable, envName, tokenRef}` from `credentials.describe` — the full token never reaches the browser, is never logged, and is cleared from the input after saving.
  - **Policy**: `writeEnabled`, `dryRun`, `allowRepos` (one `owner/repo` per line), `allowHosts`, plus advanced `github.enabled`/`gitee.enabled`, `tokenRef`, `apiBase`, `github.ghCommand`. Saved with DSH's official `ctx.configEditor.edit(entry, change)` (the plugin never edits profile YAML itself); the plugin hot-reloads with the new config. Token-only saves do not touch config.
  - Server-side validation (400 `invalid`) for every field; `unsupported` (400) with a clear message when the profile lacks configEditor/credentials; existing CSRF guard still applies; every save writes a `settings.update` audit entry (field names only, no token values).
  - `stateDir` stays yaml/env-only (`PROJECT_HUB_STATE_DIR`); the page lists all configurable fields.

### Added — read-only `project_hub` agent tool

- Registers via optional `ctx.inject(['tools'], ...)` (the plugin still loads without a tools service). Actions: `status`, `projects`, `issues`, `issue`, `pulls`, `pull`, `milestones`; parameters `platform, project, state, q, labels, assignee, milestone, number, page, limit`. Read-only (GET adapter methods only), respects `allowHosts`, shares the same credential resolution as the UI, returns readable Markdown with paging hints, and converts errors into `错误 (code): message` results.
- Shared policy/registry construction moved to `lib/hub.js` so the routes and the tool use identical allowHosts filtering.

### Changed — rename and UI redesign

- **Renamed 「项目枢纽 / Project hub」→「项目看板 / Project board」** (sidebar entry, page title, Settings nav, locale metadata, icon aria-label, README/docs/package description). Package name `dsh-project-hub`, ids, routes, slot ids and NS are unchanged.
- **UI redesign** of the main page using DSH theme tokens only: new header/status layout, card and row hierarchy, state icons and pills, modern tabs, focus-visible rings, spinner with `prefers-reduced-motion`, responsive layout; screenshots under `docs/screenshots/`.
- i18n: new Chinese/English settings strings; write-disabled notes now point at DSH Settings → Project board.

### Tests

- Added `test/settings.test.mjs` (8), `test/tools.test.mjs` (10), `test/settings-ui.test.mjs` (6) and route-count updates; `pnpm run check` green (109 tests).

### Fixed

- English i18n dictionary was missing `write.not.allowed` (fell back to Chinese); added.

## 0.2.2 (2026-12-22)

- **Governance for writes (M1 contract items)**:
  - `dryRun` config (default `false`) and per-request `dryRun:true`: every write route validates and returns `{dryRun:true, executed:false, plan}` without any upstream write; audit outcome `dry_run`; the panel shows a dry-run chip when `writeEnabled` + `dryRun` are both on.
  - **Append-only audit log**: every write intent appends one JSON line to `%LOCALAPPDATA%\dsh-project-hub\audit.jsonl` (override with `PROJECT_HUB_STATE_DIR` or config `stateDir`), outcome `ok`/`error`/`dry_run`, no tokens. New read-only route `GET /api/dsh-project-hub/audit?limit=200`.
  - **Idempotency keys**: POST writes accept `idempotencyKey`; a key completed successfully within 24h returns the cached result with `replayed:true` and no second upstream call (verified against the live GitHub API: repeated issue create did not duplicate). Failed writes are not cached; concurrent calls share one in-flight promise.
  - **allowHosts**: custom `github.apiBase` / `gitee.apiBase` hostnames must be listed in `allowHosts` (built-in `api.github.com` / `gitee.com` always allowed); blocked platforms are reported as `forbidden` in `/status` problems and `/projects` failures.
- **UI/API gap closure**:
  - `/projects` now forwards `page` and `q` (limit 1–100) and returns `page.nextPage`; the panel offers a "加载更多仓库 / Load more repositories" button.
  - i18n: `Milestone:` label, the milestones state label and PR states now go through the dictionary; added English/Chinese dry-run strings.
  - `/status` policy now exposes `dryRun`, `allowHosts`; README/README.en document all new config fields, the audit endpoint and paging.
- Tests: 85/85 (7 new: dryRun, idempotency replay, failed-write audit, allowHosts block, projects paging, UI load-more, dry-run chip). `pnpm run check` green.
- Real-world validation: 13 evidence-backed issues filed on `luocheng812/dsh-panorama` through the project-hub write route (issue/create), audited, replayed once by idempotency key without a duplicate.

## 0.2.1 (2026-12-22)

- 包管理迁移：npm → **pnpm 12.18.0**（`packageManager` + `pnpm-lock.yaml` + `pnpm-workspace.yaml`）；删除 `package-lock.json`；`check` 改用 `pnpm run …`；`.prettierignore` 改忽略 `pnpm-lock.yaml`；README / README.en 的 npm 命令改 pnpm。
- 新增 GitHub Actions CI（`.github/workflows/ci.yml`，ubuntu/windows × Node 22/24，pnpm frozen-lockfile + check + pack --dry-run）。
- 测试 78/78、`pnpm run check` 全绿、`pnpm install --frozen-lockfile` 通过。

## 0.2.0 (2026-12-22)

- Read-only UI: every write control is hidden when `writeEnabled` is false (Host still returns `forbidden`).
- Issue editing, comment lists for issues and pull requests, and load-more comment paging in the panel.
- Milestone editing; pull request creation; list paging (25 per page, previous/next) for issues and pull requests.
- Pull request actions are state-gated on both client and adapter (open -> review/merge/close, closed -> reopen, merged -> comment only).
- Safer merge: `expectedHeadSha` is required and checked against the live PR head (GitHub and Gitee, fail-closed when the head SHA is missing); merge method is validated.
- GitHub source-branch deletion (optional) now targets the real PR head ref and reports deletion failures as a `warning` instead of swallowing them.
- GitHub free-text issue search now uses the Search API; the plain issues endpoint no longer sends the unsupported `q` parameter.
- GitHub pull diff now uses the shared HTTP wrapper (timeout, error classification, redaction, GET retry).
- Gitee diff is rebuilt from the files API with rename/new/deleted/binary markers and a `truncated` flag at 100 files.
- Capability matrix is derived from adapter declarations; removed phantom capabilities (`force_review`, `test_pass`) and unimplemented fake flags (`autoMerge`, `viaAutomation`).
- Plaintext `github.token` / `gitee.token` plugin config fields are no longer read; tokens come only from DSH credentials, environment, or the GitHub CLI keyring.
- Added jsdom + React UI tests mounting the generated client, plus API tests for search, comments, diff, merge safety, state gates and capability truthfulness (78 tests after the hardening pass).
- Gap-closing pass: issue/PR/milestone `number` parameters now reject path-like or non-identifier values (400 `invalid`, before upstream), closing an `allowRepos` path-traversal bypass; `project` paths reject URL-escaping characters (`\`, `?`, `#`, whitespace, `%`; Unicode letters allowed); `state` filters are restricted to `open|closed|all` (400 otherwise); `issue/update` rejects an empty title and `pull/create` rejects whitespace-only title/head/base before upstream; 5 new tests. Total 78 tests.
- Gap-closing pass: `/projects` isolates per-platform failures (`failures[]`) and the panel shows a warning instead of losing all repositories; GitHub HTTP 403 rate limits are now classified as `rate_limited` and retried on GET.
- Second-pass hardening: server-side title validation for issue/milestone create and milestone update; Host entry wiring/disposal test; fork branch deletion respects allowRepos; multi-assignee editing preserved; GitHub milestone due date can be cleared with null; Gitee progressing issues round-trip; Gitee diff includes standard `---`/`+++` headers; stale client responses are ignored; Gitee issue list uses `sort=updated`; allowRepos is reflected in the panel; issue paging no longer stops early when GitHub returns a full page of pull requests mixed into the issues endpoint; upstream `rate_limited` maps to HTTP 429; project paths with extra or dot segments are rejected; cross-site browser writes (`Sec-Fetch-Site: cross-site`) are refused with 403 before any upstream call; Gitee issue listing now sends its documented `sort=updated` value instead of `updated_at`.
- Added plugin detail documents, an illustrative preview, an English README, and a build-drift check (`npm run build:check`).

## 0.1.0 (2026-12-22)

- Initial GitHub + Gitee adapters (issues, milestones, pull requests).
- HTTP routes under /api/dsh-project-hub, owner-authenticated, writes gated by writeEnabled.
- Client panel with Issues / Milestones / Pull requests views.
- Unit tests with mocked fetch for both adapters.
