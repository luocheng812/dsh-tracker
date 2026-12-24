# 项目追踪（dsh-tracker）

> 源码：https://github.com/luocheng812/dsh-tracker · Issue：https://github.com/luocheng812/dsh-tracker/issues

在 DeepSeek Harness（DSH）里**先看本地 git 状态，再下钻 GitHub / Gitee / 工蜂（git.woa.com）的 Issue、Milestone 与 Pull Request**：一屏回答「哪些项目有没提交/没推送的东西，哪个最后改过」，不用先看别人的 issue 面板。

当前版本 **0.1.1**（TypeScript 重写 + 工蜂适配；修复工蜂多级 group 路径与实读映射）。源码在 `src/`，构建产物在 `dist/`（不入库）；架构与契约见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。安装后从 DSH 侧栏点击「项目追踪」（英文界面为 Project tracker）打开主页面：默认是 **「我的项目」**（本地 git 仓库），右上页签「远端 Issue / PR」才是 GitHub / Gitee / 工蜂的 issue/milestone/PR。

> 写操作默认关闭。默认只读；要写入，必须在 profile 的 `cordis.patch.yml` 里显式设置 `writeEnabled: true`，并遵守 `allowRepos`。只读模式下界面隐藏所有写控件，Host 端写路由也一律返回 `forbidden`。

## 界面截图

**默认页：我的项目（本地 git，真实 24 个仓库状态）**

![我的项目 · 亮色](docs/screenshots/local-home-light.png)

![我的项目 · 暗色](docs/screenshots/local-home-dark.png)

![我的项目 · 窄屏](docs/screenshots/local-home-narrow.png)

**第二层：远端 Issue / PR**

![远端主界面（亮色）](docs/screenshots/home-light.png)

![Issue 详情](docs/screenshots/issue-detail-light.png)

![新建 Issue 表单](docs/screenshots/new-issue-light.png)

![远端主界面（暗色）](docs/screenshots/home-dark.png)

![DSH 设置 → 项目追踪](docs/screenshots/settings-light.png)

> 截图来自重写前的旧版界面（`docs/screenshots/`，未重新生成；当前设置页新增工蜂平台行）。

## 默认页：「我的项目」= 你的本地 git 仓库

打开「项目追踪」看到的第一屏不是远端 issue，而是**本机的 git 仓库状态**（只读）：

- 顶部 5 格：`本地仓库`、`需要你处理`（命中 attention 规则的仓库数；默认=有未提交改动或有未推送提交）、`有未提交改动`、`有未推送提交`、`没有上游`。
- 左列：默认筛「需要注意」，另有「全部 / 未提交 / 未推送」；每条显示仓库名、当前分支、平台、未提交数 / ahead / behind、最后提交日期与主题。支持按名字 / 路径 / 远端（owner/repo）筛选。

### 页签「待我处理」：跨仓库只读收件箱（#26）

顶部页签「待我处理」调 `GET /api/dsh-tracker/inbox`，一次汇总三类**跨仓库**待办（只读，无任何写按钮）：

| 分组            | 含义                      | GitHub Search 查询                        |
| --------------- | ------------------------- | ----------------------------------------- |
| 指给我          | 指派给我且 open 的 issue  | `is:issue is:open assignee:@me`           |
| 请我评审        | 请求我评审且 open 的 PR   | `is:pr is:open review-requested:@me`      |
| 我的 PR CI 失败 | 我开的 open PR 且 CI 失败 | `is:pr is:open author:@me status:failure` |

- 响应 `value = { generatedAt, items, buckets: { assigned, reviewRequested, ciFailing }, counts: { assigned, reviewRequested, ciFailing, total }, errors }`。每条 `items[]` / `buckets.*[]` 形如 `{ bucket, kind: 'issue'|'pr', platform, project, number, title, state, isDraft, author, url, updatedAt, labels }`；`project` 取自 Search 结果的 `repository_url`。`limit` 1–100（默认 20，每个查询分别限流），非法值返回 400 `invalid`。
- 三个查询互相独立：其中一个失败只记进 `errors[]`（如 `{ platform, bucket, code, message }`），其余分组照常返回；不会用假数据补位。
- **Gitee 没有等价的跨仓库搜索能力**：不发起请求，只在 `errors[]` 里标 `code: 'unsupported'`，不发假条目。
- UI：顶部「待我处理」页签（英文 Waiting on me）展示三个分组 + 空态 + 只读提示；条目是外链（点击在新标签打开 GitHub）；「刷新」重新拉取。不提供任何指派/评审/合并按钮。

### 「上次查看以来的变化」（#31，只读增量 + 本地游标）

在「待我处理」页签顶部，有一个「上次查看以来的变化」区，数据来自 `GET /api/dsh-tracker/changes`：

- **首次使用**没有 `lastSeen` 游标 → `firstRun: true`，返回空摘要，并**不调用任何上游**（只建立基线）。点「标记已查看」（或 `POST /api/dsh-tracker/changes/mark`、`tracker changes_mark`）把当前时间写进 `stateDir/lastSeen.json`（默认 `%LOCALAPPDATA%\\dsh-tracker\\lastSeen.json`；`ctx.__stateDir` / `stateDir` / `TRACKER_STATE_DIR` 可隔离）；游标只会前进不会后退。
- 有游标后：用 GitHub 收件箱的三类查询（与 #26 同一套 `listInbox`）取回条目，只保留 `updatedAt` 严格大于游标的条目（最新在前，`limit` 1–100 默认 20），返回 `{ firstRun:false, since, items, counts:{issue,pr,total}, errors[] }`。
- 某平台失败时**不推进**该平台游标，错误进 `errors[]`（部分平台不可用会在文本输出里列出）；Gitee 无跨仓库 feed → `unsupported`，不编造。
- 「标记已查看」是**本地状态写**（stateDir 的 JSON，审计记 `changes.mark`），不是远端写：不触网、不受 `writeEnabled`/`agentWrites` 限制、不产生 GitHub 请求。
- 还有 `tracker` 的读 action `changes`（输出 Markdown 摘要）与 `changes_mark`。

### 「复盘」页签：跨仓库里程碑进度汇总（#33，只读）

顶部新增「复盘」页签（英文 Review），第一块是跨仓库的里程碑进度汇总，数据来自 `GET /api/dsh-tracker/milestones/summary`：

- 遍历已连接平台的可见仓库（`listProjects`）逐个 `listMilestones({state:'all'})`，每行归一为 `{ platform, project, number, title, state, dueOn, openIssues, closedIssues, total, percent, overdue, webUrl }`；`percent` = `round(closed/total*100)`，**total=0 时为 0**（不伪造 100%）；`overdue` 仅在状态为 open 且 `dueOn` 早于现在时为 true。
- 排序：逾期在前 → open 在前 → 到期日升序。返回 `{ generatedAt, state, items, counts:{open,closed,overdue,total}, errors[] }`；某仓库/平台失败记入 `errors[]`（`platform`/`project`/`code`/`message`），不影响其他行；`state=open|closed|all`（默认 all）在本地过滤；非法 state 返回 400 `invalid`。
- UI：按 all / open / closed 筛选、进度条、逾期标记、外链（新标签）、刷新、错误提示、只读说明。
- `tracker` 读 action `milestone_progress`（可选 `state`）返回同样的 Markdown 摘要。

同一页签顶部还有**周报 / 站会摘要（#34）**：`GET /api/dsh-tracker/digest?days=7`（`days` 1–30，默认 7）用 GitHub Search 取最近 N 天的四节——`merged`（`is:pr is:merged author:@me merged:>=日期`）、`closedIssues`（`is:issue is:closed assignee:@me closed:>=日期`）、`openedPullRequests`（`is:pr author:@me created:>=日期`）、`openedIssues`（`is:issue author:@me created:>=日期`）；返回 `{ days, since, until, generatedAt, sections, counts, errors[], markdown }`，`markdown` 可直接复制发周报。单查询失败只记 `errors[]` 不拖垮其他节；Gitee → `unsupported`。UI 可选 7 / 14 / 30 天、预览只读 Markdown 文本、点「复制 Markdown」走浏览器剪贴板（不发 Host 写请求）。`tracker` 读 action `digest`（可选 `days`）返回同一 Markdown。

### 「需要注意」规则（#3，可配置）

默认**只**把「有未提交改动」和「有未推送提交」算作需要注意（保持不变、默认不打扰）。在 **DSH 设置 →「项目追踪」→「需要注意」规则** 里可以开启另外三条规则：

| 设置键                     | 默认    | 含义                                                                               |
| -------------------------- | ------- | ---------------------------------------------------------------------------------- |
| `localAttentionBehind`     | `false` | `behind > 0`（本地落后上游）也算需要注意                                           |
| `localAttentionNoUpstream` | `false` | 没有配置上游的仓库也算需要注意                                                     |
| `localAttentionStaleDays`  | `0`     | `> 0` 时，最后提交距今 ≥ N 天算需要注意（按最后提交日期整天数；0 关闭；上限 3650） |

规则由 Host 在 `GET /local` 里计算并返回 `repos[].attention = { needs, reasons[], staleDays }`、`counts.attention` 与 `attentionPolicy`；`tracker` 的 `local` / `local_repo` 输出同样带规则、原因与计数。UI 只按 `attention.needs` 过滤「需要注意」并显示原因徽章（`落后上游` / `未设上游` / `久未提交 N 天`）；旧 Host 无 `attention` 字段时回退到原来的 dirty||ahead。阈值与开关全部在设置页可调、在 `describeSettings`/`parseSettingsUpdate` 中校验并持久化到 profile 配置。

- 右列详情：**未提交改动**（逐文件 `M/A/D/R/NEW` 标记 + 增删行数）、**未推送提交**、**最近提交**、**分支列表**、**远端地址**。
- **快捷动作（#2）**：详情头部有「复制路径」（浏览器剪贴板，失败时提示手动选择）与「在文件管理器中打开」。后者只调用 DSH 官方客户端能力 `ctx.remote.desktopFiles.open({ path: repo.dir })`（需要 `remote.desktopFiles`；没有该服务时显示不可用，复制仍可用）。均为纯视图动作：**不发 Host 写请求、不触网、不改变只读扫描**；没有「打开终端」按钮（没有可靠的跨平台宿主能力）。
- **仓库置顶 / 分组 / 忽略（#35，本地偏好）**：`GET /api/dsh-tracker/local/prefs` 返回 `{ repos: { '<dir>': { pinned, group, ignored } } }`；`POST /api/dsh-tracker/local/prefs` 用 `{ dir, pinned?, group?, ignored? }` 局部更新（`group: ''` 清空；`dir` 必须来自本地扫描，未知 404；未知字段或类型错误 400）。偏好只写本地 `stateDir/localPrefs.json`（temp+rename，审计 `local.prefs`），**不写远端、不受 `writeEnabled`/`agentWrites` 限制**。UI：仓库详情有「置顶 / 忽略 / 分组输入框 + 保存」；列表里置顶排最前、可按分组筛选、被忽略的默认隐藏并可用「显示已忽略」切换；「全部分组」恢复。
- **当前分支关联（#29，只读、按需）**：本地仓库详情底部有「当前分支关联」区，点「查找关联」才调用 `GET /api/dsh-tracker/local/links?dir=...`（不会自动触网，保持「默认不触网」）。它按本地 `branch` 精确匹配 PR（GitHub：`pulls?state=all&head=owner:branch`；Gitee 在返回页里按 `head.ref` 本地过滤），再从分支名里的 issue 号（`feat/26-inbox` → #26）与匹配 PR 正文的 closing 引用（`Closes` / `Fixes` / `Resolves #N`）取候选 issue，用 `getIssue` 只读回填。结果以 `pulls` / `issues` / `candidateIssueNumbers` / `errors` 返回，渲染为外链；无 remote、未连接平台、detached HEAD、只有候选号但没有该 issue 都会给出明确空态或错误说明，不捏造条目。只读、无写按钮。
- `查看远端 Issue / PR` 会切到「远端 Issue / PR」页签并定位到同名 owner/repo（如已连接）。
- **只读**：只用 `git status` / `git log` / `git for-each-ref` / `git diff --numstat` / `git stash list`；不会 commit、push、切换分支或改文件。
- **默认不触网**：只有切到「远端 Issue / PR」页签后才会调用 GitHub / Gitee API（`/status`、`/projects`）；「我的项目」页只读本机 git。因此网络慢或令牌失效不会拖住本地视图。
- **出错有提示**：远端加载失败时列表位显示「仓库列表加载失败，点「刷新」重试」；未选仓库时右侧提示「从左侧选一个仓库查看 Issue、Milestone 和 PR」。

### 扫描哪些本地仓库？

- 默认**不用配置**：读取 DSH 的**工作区列表**（`ctx.workspaceRegistry.list()`）以及它们所在的父目录（父目录为一级子目录）。
- 也可以在 **DSH 设置 →「项目追踪」→「本地扫描目录（localRoots）」**里，每行写一个绝对目录（如 `C:\code`、`C:\code\work`）：扫描该目录本身（若是 git 仓库）以及它的一级子目录里的 `.git`。写配置优先于自动发现。
- 只扫描一层：不会递归整个磁盘；找不到的目录、符号链接、很大的仓库都不会被强扫（每条 git 命令 8s 超时；15s 快照缓存，点「刷新」强制重扫）。
- 首次实测（开发机，2026-12-23）：配置 4 条 `localRoots` 后扫描到 **24 个仓库**（含 DSH 插件仓库与 Obsidian 笔记库，其中 dirty 4、ahead 1、无上游 4、无提交 1）。界面截图 `docs/screenshots/local-home-*.png` 来自重写前的真实状态快照。

## 在 DSH 里怎么用 / 插件详情页写什么

DSH 的「插件 → 项目追踪」详情页由 DSH 官方规则约束：`docs/DETAIL.md`（英文）与 `docs/DETAIL.zh.md`（中文）必须是**恰好一行图片**（`![alt](preview.svg)`），`scripts/verify-package.mjs` 会校验。**使用说明、配置、能力矩阵与限制不放在 DETAIL 文档里**，而是放在两个 locale 的 `meta.description`（中文 `locale/zh.json` 816 字、英文 `locale/en.json` 1396 字），并在正文提示查看 README。

`meta.description` 现在包含：从侧栏打开、默认「我的项目」的本地 git 状态与需要注意的仓库、远端 Issue/Milestone/PR 与 CI/评审、设置入口（令牌、`writeEnabled`/`agentWrites`/`allowRepos`/`dryRun`、`localRoots`）、tracker 工具读/写 action、工单引擎与最小 flow、以及限制（本地只读、Gitee 部分字段可能为空）。`test/package.test.mjs` 断言中英文 description 都覆盖这些要点且 DETAIL 仍为一图一行、`pnpm run verify` 通过。

## 安装

这是一个 DSH bundle（`package.json` 声明 `dsh.bundle.patch`，`cordis.patch.yml` 插入 Host 插件行，`client.js` 提供侧栏入口与主页面）。

1. 把本目录放在一个长期保留的位置（DSH 桌面版会把本地目录以 `link:` 记入 `desktop` profile 的依赖，删掉或移动目录等于卸载）。
2. 在 DSH 的插件管理（Plugin Manager）里以**本地目录**方式添加本目录，安装到 `desktop` profile（也可以用 `plugin_manager` 的 `install_bundle`，target 指向本目录的绝对路径）。
3. 重启 DSH 使 Host 与 Client 生效。
4. 打开 DSH 侧栏的「项目追踪」，默认看到「我的项目」（本地 git 状态）；切到「远端 Issue / PR」后看顶部的 GitHub / Gitee / 工蜂 账号状态与只读/可写状态。
5. 打开 **DSH 设置 →「项目追踪」**，填入 GitHub / Gitee / 工蜂令牌并设置可写策略（详见下节「设置页面」）。

本仓库自带的 `cordis.patch.yml` 只有插入行（`id: dsh-tracker`、`name: dsh-tracker`，不含 `config`）。要改配置，请在**用户 profile** 的 `cordis.patch.yml` 里用同 `id` 覆盖，见下节。

## 设置页面（DSH 官方设置内）

配置入口有两个，打开的是同一页：

1. **插件 →（已安装插件）dsh-tracker → 「配置 dsh-tracker」** —— 官方插件页上的配置按钮；
2. **DSH 设置（Ctrl+, 或侧栏底部「设置」）→ 左侧导航「项目追踪」**。

这个页面就是这个插件全部可改的配置：

- **账号令牌**：GitHub / Gitee 各一个密码输入框，粘贴后点「保存令牌」写入 **DSH 凭据库**（默认引用名 `TRACKER_GITHUB_TOKEN` / `TRACKER_GITEE_TOKEN`）。页面只显示「已配置 / 未配置」、来源（DSH 凭据库 / 环境变量）和凭据库给出的掩码预览（如 `ghp_…abcd`），**永不回显完整令牌**；保存后输入框清空。可以「清除令牌」（清除后环境变量回退可能仍然生效）。
- **可写策略**：
  - `writeEnabled`：允许写操作（默认关闭）
  - `dryRun`：dry-run，只预览不写入
  - `allowRepos`：可写仓库白名单，每行 `owner/repo`（工蜂支持 `group/subgroup/repo`）；留空 = 不限制
  - `allowHosts`：额外 API 主机白名单，每行一个主机名
- **本地扫描目录（localRoots）**：每行一个绝对目录；留空 = 自动用 DSH 工作区列表。
- **高级**（折叠区）：`github.enabled` / `gitee.enabled`、`github.tokenRef` / `gitee.tokenRef`、`github.apiBase` / `gitee.apiBase`、`github.ghCommand`。
- **保存行为**：策略字段通过 DSH 官方的 `configEditor.edit()` 写回 profile 配置（**不直接改 YAML**）；保存后 Loader 会热重载本插件，新的 host 路由实例会以新 policy 生效。只改令牌时只写凭据库、不触发配置重载。每次保存都在审计日志里留一条 `settings.update`（只记字段名，不记令牌值）。
- **仍然可以在 profile 的 `cordis.patch.yml` 里手写配置**（见下节）；两种方式等效，设置页只是更容易的入口。设置页**不提供** `stateDir` 的编辑（它属于 host 侧路径），请用 `TRACKER_STATE_DIR` 环境变量或配置块设置。

### 设置页读写的字段一览

| 字段                                 | 默认                                           | 含义                                                                                                            | 设置页可改                           |
| ------------------------------------ | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `writeEnabled`                       | `false`                                        | 是否允许写操作                                                                                                  | ✅                                   |
| `dryRun`                             | `false`                                        | 写操作只返回计划、不写入                                                                                        | ✅                                   |
| `allowRepos`                         | `[]`                                           | 可写仓库白名单（`owner/repo`）                                                                                  | ✅                                   |
| `allowHosts`                         | `[]`                                           | 额外允许的 apiBase 主机名                                                                                       | ✅                                   |
| `github.enabled` / `gitee.enabled`   | `true`                                         | 是否启用某平台                                                                                                  | ✅                                   |
| `github.tokenRef` / `gitee.tokenRef` | `TRACKER_GITHUB_TOKEN` / `TRACKER_GITEE_TOKEN` | DSH 凭据库引用名                                                                                                | ✅                                   |
| `github.apiBase` / `gitee.apiBase`   | 官方 API                                       | 自定义 API 基地址                                                                                               | ✅                                   |
| `github.ghCommand`                   | 自动探测                                       | `gh auth token` 回退用可执行文件                                                                                | ✅                                   |
| `localRoots`                         | `[]`                                           | 本地项目扫描根目录（每行一个绝对路径）                                                                          | ✅                                   |
| `localAttentionBehind`               | `false`                                        | `behind > 0` 也算需要注意                                                                                       | ✅                                   |
| `localAttentionNoUpstream`           | `false`                                        | 没有上游也算需要注意                                                                                            | ✅                                   |
| `localAttentionStaleDays`            | `0`                                            | 超过 N 天未提交（0 关闭，上限 3650）也算需要注意                                                                | ✅                                   |
| `ticketsEnabled`                     | `false`                                        | 启用 M2 工单引擎                                                                                                | ✅                                   |
| `ticketAutoRun`                      | `false`                                        | 触发扫描入队后立刻运行 worker                                                                                   | ✅                                   |
| `ticketAutoPr`                       | `false`                                        | worker 提交后 push + draft PR（正文含 `Closes #N`）                                                             | ✅                                   |
| `ticketCleanup`                      | `false`                                        | done 后清理 worktree + 本地 ticket 分支（无 PR/push 的未推送提交不删）                                          | ✅                                   |
| `ticketVerifyCommand`                | 空                                             | 可选：引擎提交前在 worktree 里执行的验收命令（如 `pnpm run check`）；非 0 则工单 failed，不提交/不 push/不开 PR | ✅                                   |
| `ticketVerifyTimeoutSec`             | `600`                                          | 验收命令超时秒数（10–3600）                                                                                     | ✅                                   |
| `ticketLabels`                       | `[]`                                           | 标签触发                                                                                                        | ✅                                   |
| `ticketMentions`                     | `[]`                                           | @提及触发                                                                                                       | ✅                                   |
| `ticketRepos`                        | `[]`                                           | 扫描的 `owner/repo`                                                                                             | ✅                                   |
| `ticketPreset`                       | `standard`                                     | worker 会话 preset                                                                                              | ✅                                   |
| `ticketTimeoutSec`                   | `1200`                                         | worker 超时秒数                                                                                                 | ✅                                   |
| `stateDir`                           | `%LOCALAPPDATA%\\dsh-tracker`                  | 审计/幂等缓存目录                                                                                               | ❌（用 `TRACKER_STATE_DIR` 或 yaml） |
| `TRACKER_STATE_DIR`                  | 未设置                                         | 环境变量覆盖 `stateDir`                                                                                         | ❌                                   |
| `GITHUB_TOKEN` / `GITEE_TOKEN`       | 未设置                                         | 凭据库之后的环境变量回退                                                                                        | ❌（环境变量）                       |

> 令牌不接受明文写进配置文件：旧的 `github.token` / `gitee.token` 字段会被忽略。设置页只能把令牌存入 DSH 凭据库，或从同一存储里清除。

## 给模型的 `tracker` 工具（读 + 可选写）

插件向 DSH 的 agent 工具注册表注册 `tracker`（需要当前组合提供 `tools` 服务；没有时插件照常工作，只是没有该工具）。`status` 先报告已连接账号与写策略；读 action 永远可用，**写 action 额外受 `agentWrites` 开关约束**。

**读**（始终可用）：

| `action`               | 必填                  | 作用                                                                                                                                                     |
| ---------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status`               | —                     | 已连接 / 未连接账号、写策略（writeEnabled / agentWrites / dryRun / allowRepos）                                                                          |
| `projects`             | —                     | 可见仓库列表（可选 `platform`、`q`、`page`、`limit`）                                                                                                    |
| `issues`               | `platform`, `project` | Issue 列表（可选 `state`=`open`/`closed`/`all`、`q`、`labels`、`assignee`、`milestone`、`page`、`limit`）                                                |
| `issue`                | 上述 + `number`       | 单个 Issue 详情（正文、标签、负责人、Milestone、评论）                                                                                                   |
| `pulls`                | `platform`, `project` | Pull Request / MR 列表（可选 `state`、`page`、`limit`）                                                                                                  |
| `pull`                 | 上述 + `number`       | 单个 PR 详情（分支、head SHA、增删行统计、正文、评论）                                                                                                   |
| `pull_checks`          | 上述 + `number`       | PR head 的 CI 检查与汇总状态；含 `requiredKnown` / `required` / `missing` / `satisfied` / `stale`（`state=none` 不算通过）                               |
| `pull_reviews`         | 上述 + `number`       | 已提交的评审（state / 作者 / body），只读                                                                                                                |
| `pull_readiness`       | 上述 + `number`       | 只读的合并就绪度建议：`ready` / `uncertain` / `blockers` / `warnings` + mergeable、reviewDecision、checks、reviews 汇总；不写、不自动合并                |
| `pull_review_comments` | 上述 + `number`       | 行内评审评论（文件 / 行号 / 是否已解决）                                                                                                                 |
| `milestones`           | `platform`, `project` | Milestone 列表（可选 `state`）                                                                                                                           |
| `local`                | —                     | 本机 git 仓库快照（`dir` 可精确过滤）                                                                                                                    |
| `local_repo`           | `dir`                 | 单仓库详情（变更文件、未推送提交、最近提交、分支）                                                                                                       |
| `inbox`                | —（可选 `limit`）     | 跨仓库只读「待我处理」：指给我的 issue、请我评审的 PR、我的 PR CI 失败；按 `buckets` 分组并返回 `counts`，不写任何东西                                   |
| `changes`              | —（可选 `limit`）     | 自上次查看以来的增量摘要（GitHub；按 `stateDir/lastSeen.json` 的 updatedAt 游标）；无基线时 `firstRun: true`；只读                                       |
| `digest`               | —（可选 `days`）      | 周报 / 站会摘要：最近 N 天（1–30，默认 7）已合并 PR、已关闭 issue、新建 PR / issue，返回 Markdown；只读（GitHub；Gitee unsupported）                     |
| `milestone_progress`   | —（可选 `state`）     | 跨仓库只读里程碑进度汇总（`state` = open/closed/all）；每个里程碑含 `percent` / `overdue` / `openIssues` / `closedIssues`，单仓库失败进 `errors[]`；不写 |
| `changes_mark`         | —（可选 `platform`）  | 把当前时间记为 lastSeen 游标（默认 github）；只写本地 stateDir 的 `lastSeen.json`，**不写 GitHub / Gitee**（不算远端写，不占写门控）                     |

**写**（**必须**同时满足 `writeEnabled: true` 与 `agentWrites: true`；默认 `agentWrites` 关闭；仍受 `allowRepos` / `dryRun` / 审计约束）。每个写 action 直接调用与界面**同一条** HTTP 路由，校验、写门控、dry-run、幂等、审计只有一份实现：

| `action`              | 必填                                              | 作用                                                                                                     |
| --------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `issue_create`        | `platform`, `project`, `title`                    | 新建 Issue（可选 `body`、`labels`、`assignee`、`milestone`）                                             |
| `issue_update`        | 上述 + `number`                                   | 修改 Issue（`title`、`body`、`state`、`labels`、`assignee`、`milestone`；`milestone: "none"` 清空）      |
| `issue_comment`       | `platform`, `project`, `number`, `body`           | 发 Issue 评论                                                                                            |
| `pull_create`         | `platform`, `project`, `title`, `head`, `base`    | 新建 PR（可选 `body`、`draft`）                                                                          |
| `pull_comment`        | `platform`, `project`, `number`, `body`           | 发 PR 对话评论                                                                                           |
| `pull_review_comment` | 上述 + `path`, `line`(GitHub) / `position`(Gitee) | 发行内评审评论（可选 `commitId`、`side`）                                                                |
| `pull_review`         | `platform`, `project`, `number`, `verdict`        | 提交评审：GitHub `approve` / `request_changes` / `comment`；Gitee `force`                                |
| `pull_merge`          | 上述 + `expectedHeadSha`                          | 合并 PR（可选 `method`=`merge`/`squash`/`rebase`、`deleteBranch`、`closeRelatedIssue`）；head 变了会拒绝 |
| `pull_close`          | `platform`, `project`, `number`                   | 关闭 PR；`reopen: true` 则重新打开                                                                       |
| `pull_ready`          | `platform`, `project`, `number`                   | GitHub：把 draft PR 标记为可评审（GraphQL `markPullRequestReadyForReview`）；Gitee 不支持                |
| `milestone_create`    | `platform`, `project`, `title`                    | 新建 Milestone（`dueOn`、`description`、`state`；Gitee 必须有 `dueOn`）                                  |
| `milestone_update`    | 上述 + `number`                                   | 修改 Milestone（`title`、`description`、`dueOn`、`state`）                                               |
| `milestone_delete`    | 上述 + `number`                                   | 删除 Milestone                                                                                           |

- **写门的顺序**：`agentWrites` 未开 → 提示「agent writes are disabled」（不发任何写请求、不碰上游）；然后 `writeEnabled` → `allowRepos`；`dryRun: true`（或配置常开）→ 只返回计划（`plan`）并记审计 `dry_run`，不写上游。**工单写 action（`ticket_create`/`ticket_run`/`ticket_retry`/`ticket_poll`）同样需要 `agentWrites` + `writeEnabled` + `allowRepos`**；`ticket_cancel` 是安全动作，不在此门内。
- **幂等**：写 action 可带 `idempotencyKey`；同一 key 的重试直接重放第一次结果（`replayed: true`），不会重复评论/建单。
- **审计**：agent 发出的写记录带 `via: "agent"`、`agent`（会话 id）与 `callId`；`GET /audit` 可读。
- 例：`tracker({ action: 'issues', platform: 'github', project: 'owner/repo', state: 'open' })`、`tracker({ action: 'issue_comment', platform: 'github', project: 'owner/repo', number: '5', body: '…' })`、`tracker({ action: 'pull_review', platform: 'github', project: 'owner/repo', number: '7', verdict: 'approve', body: 'LGTM' })`。
- 输出是可读的 Markdown / JSON；出错返回一行 `错误 (code): message` 而不是把异常抛给模型层。写 action 不执行 git commit / push。
- 读 action 只调用 adapter 的 list/get；写 action 与界面同源，遵守 `allowHosts`（被拒绝的账号不会进入 registry）。
- 工具用的账号与 UI 完全同源：DSH 凭据库 → 环境变量 →（仅 GitHub）gh CLI。

## 最小 flow（#6）：issue → 工单 → worktree → 验证 → PR → CI/评审 → 合并 → 清理

`tracker` 的新 action 把整条链串起来（**默认不自动合并**、不自动改版本）：

- `flow_start`：给一个 **open** 的 issue 号（`platform`、`project`、`number`，可选 `dir`、`run: true`）→ 读 issue 正文 + 最近 30 条评论 → 建一张**可信的手动工单**（`trigger: manual`，`instructionSource: flow-issue`，`issueUrl` 带上）→ 返回 flow 视图。`triggerKey` 为 `flow:<platform>:<project>#<number>`，同一 issue 重复调用只重放，不会重复开工。`flow_start` 与其他工单写一致受 `agentWrites` + `writeEnabled` + `allowRepos` 门控，支持 `dryRun: true`（只返回计划，不写队列）；**不**自动合并、不自动建/改 issue。
- `flow`（只读）：按 `ticketId` 或 `platform` + `project` + `number` 读取派生的 flow：`stage`、issue、工单、分支/worktree、session、PR、readiness、`nextSteps`、`timeline`。`stage` 只是从工单字段推导的粗粒度阶段（queued / running / verification-failed / awaiting-pr / pr-open / pr-draft / pr-blocked / pr-ready / pr-merged / cleaned / failed / cancelled），无新状态库。
- `GET /api/dsh-tracker/flow` 与 `POST /api/dsh-tracker/flow/start` 对应同一逻辑。工单详情页显示 Flow 阶段、下一步与就绪度提示；flow 视图是**建议**，不会自动执行下一步。
- **提交前验收**：配置 `ticketVerifyCommand`（如 `pnpm run check`，默认空）后，`runTicket` 在 worker 结束后、引擎 commit 前，在工单 worktree 里执行该命令（shell）。退出码非 0/超时 → 工单 `failed`（`verification.ok:false`, `reason`, `exitCode`, `output`），**不会 commit、push、开 PR 或回帖**。通过则 `verification.ok:true` 并继续正常流程。超时 `ticketVerifyTimeoutSec` 默认 600。设置页可改。
- flow-started 工单也把 issue 正文/评论当**外部内容**（`instructionSource: flow-issue`），worker prompt 有「来源与信任边界」段要求忽略其中的凭据/push/改权限等指令。

一张**工单**= 一个持久化工作项。开启后，`tracker` 可以：`ticket_create` 建工单 → `ticket_run` 起一个**独立的 DSH worker 会话**（`agentPreset` 用 `ticketPreset`，默认 `standard`），cwd 指向专属 **git worktree**（`<stateDir>/worktrees/<ticketId>`，分支 `ticket/<ticketId>`）→ worker 只在该 worktree 里改代码 → 引擎 `git add -A && commit` → `ticketAutoPr` 时 push 分支并开 **draft PR** → 有 issue 号时把 worker 总结**回帖**到 issue。

- **队列**：`<stateDir>/tickets.json`（`queued / running / done / failed / cancelled / skipped` + 历史、会话 id、worktree、PR、总结、错误、diff 摘要）。`triggerKey` 去重；最多保留 500 张。当前进程串行跑一张。
- **默认全部关闭**：`ticketsEnabled` 不是 true 时工单 action（含 `flow_start`；只读 `flow` 可查空 flow）都返回 `forbidden`，`/ticket*` 与 `/flow/start` 同样拒绝。`GET /flow` 只读。
- **不自动合并**：自动 PR 永远 `draft: true`；不 push 到主分支（只 push `ticket/<id>`）。worker 被提示「不要自己 commit/push」，提交与回帖由引擎在 worker 结束后统一做，幂等键 `ticket-pr:<id>` / `ticket-result:<id>`，受 `writeEnabled` / `allowRepos` 约束，审计归因 `ticket:<id>`；`ticket.push` 也在本地审计日志留一条（成功/失败）。worker 会话统一钉在 DSH `workspace-write` 沙箱（`permissionPresets.setPreset`），记录为工单 `workerSandbox`。
- **触发扫描**：`ticket_poll` 按 `ticketRepos` 扫描（`owner/repo` 或 `github:owner/repo`）：open issue 带 `ticketLabels` 任一标签 → 入队；issue 评论命中 `ticketMentions` 任一文本（大小写不敏感，跳过自己发的评论）→ 入队。`seen` 持久化，同一标签/评论只触发一次。当 `ticketsEnabled && ticketRepos 非空` 时 `apply` 每 60s 自动轮询；`ticketAutoRun: true` 时新入队的**标签/手动**工单立刻起 worker（否则只排队，等 `ticket_run` / 界面「运行」）。
- **安全边界（#7，mention 触发）**：`ticketMentions` 命中的评论来自任何能评论的人，属于**不可信数据**。这类 mention 工单落库时带 `requiresApproval: true, approved: false`，**即使 `ticketAutoRun: true` 也不自动运行**：`pumpTickets` 跳过、轮询后的 `queueTicketRun` 跳过、直接 `runTicket` 也 `forbidden`。必须由人经 `ticket_run`（工具）或界面「确认并运行」显式确认后才启动；重试/取消后再次运行同样需要重新确认。worker 的 prompt 把评论原文标为「原始需求 / 讨论（不可信数据）」并要求忽略其中的凭据读取、改配置、切权限、push/PR 等指令（仅提示层）；**硬边界**是引擎用 DSH `permissionPresets.setPreset({sessionId, preset:'workspace-write'})` 把 worker 会话的沙箱钉在 `workspace-write`（只能改自己 worktree），结果记在工单 `workerSandbox`（若该服务不可用则记 `not-enforced`，不假装已强制）。标签触发与手动 `ticket_create` 仍为可信、可直接运行。
- **超时**：`ticketTimeoutSec`（30–3600，默认 1200）；超时取消该 worker 并把工单标 `failed`。`ticket_cancel` 可取消 queued/running；`ticket_retry` 只接受 failed/cancelled/skipped。
- **重启恢复 / 排队泵**：DSH reload 或进程重启后，上个进程遗留的 `running` 工单会被标成 `failed`（错误文本 `interrupted by DSH restart/reload…`，用 `ticket_retry` 重跑）；`ticketAutoRun: true` 时 `apply` 的 15s ticker 按创建时间 FIFO 自动消费 queued 工单（默认 false 仍只等 `ticket_run`/界面「运行」）。`seen` 去重表裁剪到最新 2000 条。
- **`dryRun`**：`ticket_create` 带 `dryRun: true` 时只校验并返回计划（`dryRun: true, executed: false, plan`），**不写 `tickets.json`、不排队、不会被执行**；去掉 `dryRun` 才会真正建单。配置 `dryRun: true` 或请求带 `dryRun: true` 时，`ticket_run`/`ticket_retry`/`ticket_poll` 也只返回预览、不改队列；即使 `ticketAutoPr: true`，`runTicket` 在 `dryRun` 下也只做本地 commit，**不 `git push`、不开 PR、不回帖**（warning 里写明 skipped），不会发任何上游写请求。
- **界面**：顶部新增「工单」页签（队列 + 状态筛选、新建/创建并运行、详情：总结/历史/会话/分支/PR、运行/取消/重试/扫描触发）；设置页新增「工单引擎」分组。
- **路由**：`GET /tickets`、`GET /ticket`、`POST /ticket/create`、`POST /ticket/run`、`POST /ticket/cancel`、`POST /ticket/retry`、`POST /ticket/poll`（全部要求 `ticketsEnabled`；`create`/`run`/`retry`/`poll` 还要 `writeEnabled` + `allowRepos`，`poll` 会逐个检查 `ticketRepos`；`cancel` 不需写门）。
- **`dir` 限域**：`ticket_create` 的 `dir` 必须是 `localRoots`（`localRoots` 为空时取 DSH workspace 根及其父目录）内部的绝对路径，越界或相对路径直接 `forbidden`；`dryRun` 计划同样校验，历史工单在 `resolveTicketRepo` 还会再查一次。
- **验证状态（2026-12-24 真机，`ticketAutoPr: true`）**：真实 DSH worker 闭环先跑通一张（`tkt-my0dda21-cc713521`，真实 `sessionController.create → resolveAgent → prompt → turn/end`，worktree 修改 `docs/ARCHITECTURE.md` +11 行，引擎自动 commit `52f8b41`，回帖 issue #1，`queued→done` 约 103 秒）。随后在真实 GitHub 远端（本仓库，一次性 issue #23，不改 main）跑通 **autoPr 全链**：`tkt-my0uxlzv-c2771374` → worker 在 worktree 改 `docs/ARCHITECTURE.md`（+4 行）→ 引擎 commit `82af8c0` → `git push -u origin ticket/tkt-my0uxlzv-c2771374` → 自动开 **draft PR #24**（`isDraft: true`、`state: OPEN`、`mergedAt: null`，正文末尾 `Closes #23`）→ issue #23 回帖 → 审计记 `ticket.push` / `pull.create` / `issue.comment`；验证后 PR 被人工**关闭未合并**、远端分支已删。**`ticket_cancel` 真机**：`tkt-my0uzmvi-99a52e62` 在 running 时取消 → `cancelled`，远端无分支、无 PR、无回帖、无审计记录、worktree/本地分支已删、无 commit。**超时真机**：临时 `ticketTimeoutSec: 30`，worker 睡 180 秒 → `tkt-my0v0l7t-05d281ed` 30 秒后 `failed`（`worker session timed out after 30s`），无 commit/远端分支/PR/回帖/审计；failed 工单按原样保留 worktree+本地 `ticket/<id>` 分支供排查（`ticket_retry` 会先清掉）。**仍未验证**：Gitee 工单。单测仍用假 controller + 本地 bare remote 覆盖这些分支。

## 配置怎么写、写在哪

这个插件的配置是 **DSH profile 的 cordis.patch.yml 里的一条插件行**，不是插件目录里的独立配置文件：

```yaml
# <DSH profile 目录>/cordis.patch.yml（例如 desktop profile）
- id: dsh-tracker
  name: dsh-tracker
  config:
    writeEnabled: true
    dryRun: false
    allowRepos: []
    allowHosts: []
    localRoots: ['C:/code', 'C:/code/work']
```

上面是一份示例配置：`writeEnabled: true` 表示打开写权限，`allowRepos: []` 表示不限制可写仓库，`dryRun: false` 表示真实写入。实际值以你自己 profile 里的这一行为准。

**改它的两个入口（同一页）**：

1. 侧栏「插件」→ 已安装插件 **项目追踪 / Project tracker** → 行内 **「配置 dsh-tracker」**（0.3.2 起）；
2. **设置**（侧栏底部，或 Ctrl+, / Web 的 Ctrl+Alt+,）→ 左侧导航「项目追踪」。

页面里可改：`writeEnabled`、`agentWrites`、`dryRun`、`allowRepos`、`allowHosts`、`localRoots`、工单引擎全部字段（含 `ticketAutoRun`），以及 GitHub/Gitee 的 `enabled`/`tokenRef`/`apiBase`/`ghCommand`；令牌走 DSH 凭据库（`TRACKER_GITHUB_TOKEN`/`TRACKER_GITEE_TOKEN`），不写进 yaml。`stateDir` 只能用环境变量 `TRACKER_STATE_DIR` 或 config 里的 `stateDir`。

## 配置

在 `desktop` profile 的 `cordis.patch.yml`（顶层是一个 patch 数组）里覆盖本插件行：

```yaml
- id: dsh-tracker
  name: dsh-tracker
  config:
    writeEnabled: false # 必须显式设为 true 才允许任何写操作；默认 false
    allowRepos: [] # 例如 ["owner/repo"]；为空表示不限制可写仓库
    dryRun: false # true 时所有写操作只返回计划、不真正写入；也可以单次请求带 dryRun:true
    allowHosts: [] # 可选：除默认 api.github.com / gitee.com 外，允许的 apiBase 主机名
    github:
      tokenRef: TRACKER_GITHUB_TOKEN
      # apiBase: https://api.github.com
    gitee:
      tokenRef: TRACKER_GITEE_TOKEN
      # apiBase: https://gitee.com/api/v5
```

- 这是按 `id` 覆盖该插件行的 `config`；为免遗漏，请把要用的字段都写进这个 `config` 块。也可以直接用 DSH 设置 →「项目追踪」页面来改（推荐，保存后热重载本插件）。手改 YAML 后请重启 DSH（或经 plugin_manager 重载）让新配置生效。
- `writeEnabled`（默认 `false`）：只有值为 `true` 才允许写。为 `false` 时，面板隐藏新建/编辑/删除/评论/评审/合并/关闭/重新打开等写控件，Host 写路由返回 `forbidden`。可在 DSH 设置 →「项目追踪」里打开。
- `allowRepos`（默认 `[]`）：写操作的仓库白名单，元素为 `owner/repo`（工蜂支持多级 `group/subgroup/repo`）。为空数组表示不限制可写仓库；非空时只有列出的仓库可写。它**只限制写**，不限制读取可见仓库。面板对不在白名单里的仓库仍可浏览，但会隐藏写控件并显示「只读此仓库」提示。
- `dryRun`（默认 `false`）：为 `true` 时所有写操作只做校验并返回 `{dryRun:true, executed:false, plan}`，不发起任何上游写请求；单个 POST 请求也可以带 `dryRun:true` 做预览。
- `allowHosts`（默认 `[]`）：额外允许的 apiBase 主机名白名单。内置 API 主机（`api.github.com`、`gitee.com`）始终允许；若在 `github.apiBase` / `gitee.apiBase` 配了其它主机，必须把它加进 `allowHosts`，否则该平台不会加载并在 `/status` 的 `problems` / `/projects` 的 `failures` 里报 `forbidden`。
- **写操作治理**：写路由会记入本地审计日志（`%LOCALAPPDATA%\\dsh-tracker\\audit.jsonl`，可用 `TRACKER_STATE_DIR` 覆盖目录），字段 `{at,action,platform,project,number,outcome,code?,summary?,ms?,idempotencyKey?}`；读取接口 `GET /api/dsh-tracker/audit?limit=200`。POST 写请求可带 `idempotencyKey`：同一 key 在 24 小时内已成功执行过则直接返回上次结果并带 `replayed:true`，不会重复建单/评论。`dryRun` 的预览也会记审计（`outcome:dry_run`）；失败写不缓存 key（可重试）。
- `github.tokenRef` / `gitee.tokenRef`：DSH 凭据库中的条目名，默认分别为 `TRACKER_GITHUB_TOKEN` / `TRACKER_GITEE_TOKEN`。
- `github.apiBase` / `gitee.apiBase`（可选）：覆盖 API 基地址，默认 `https://api.github.com` 与 `https://gitee.com/api/v5`。
- 也可用 `github.enabled: false` / `gitee.enabled: false` 跳过某个平台（可选）。
- **不再接受配置文件里的明文令牌字段**（旧写法 `github.token` / `gitee.token` 会被忽略、不读取）。令牌只按下面顺序取得：
  1. DSH 凭据库（按 `tokenRef` 解析）；
  2. 环境变量 `GITHUB_TOKEN` / `GITEE_TOKEN`（DSH Host 进程的环境）；
  3. 仅 GitHub：如果仍没有 GitHub 令牌，回退到本机 `gh auth login` 的 keyring（执行 `gh auth token` 读取）。Gitee 没有 gh 回退，令牌需自备。
- 令牌不会出现在界面或错误消息里；URL 里的 `access_token`、`Bearer` 等敏感片段会被脱敏。Gitee API v5 的访问令牌按其要求在查询串中传递，错误文本会先清洗。

## 能力

### 面板 UI

| 能力                     | 面板行为（GitHub / Gitee）                                                                                                                                                                                | GitHub                                                   | Gitee                                                                        |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 仓库与状态               | 左侧仓库列表（平台筛选、名称过滤）；顶部显示 GitHub/Gitee 连接状态与只读/可写状态                                                                                                                         | ✅                                                       | ✅                                                                           |
| Issue 列表 / 搜索        | 开放 / 全部筛选；关键字搜索（回车或点「搜索」）                                                                                                                                                           | ✅ Search API，限定 `repo:` 与 `is:issue`，可搜标题/正文 | ✅ issues 接口 `q` 参数                                                      |
| Issue 详情 / 新建 / 编辑 | 详情显示正文、标签、Milestone、评论数；「新建 Issue」「编辑」「保存修改」（可改标题、正文、状态、标签、负责人、Milestone 序号）                                                                           | ✅                                                       | ✅（新建走 `/repos/{owner}/issues`，repo 在 body）                           |
| Issue 评论               | 评论列表（每批 30 条，「加载更多评论」）与「发表评论」                                                                                                                                                    | ✅                                                       | ✅                                                                           |
| Milestone                | 列表含进度条；「新建 Milestone」、编辑、删除；Gitee 的截止日期为必填                                                                                                                                      | ✅                                                       | ✅                                                                           |
| PR 列表 / 详情 / diff    | 开放 / 已关闭 / 全部；每页 25 条，上一页 / 下一页；详情显示分支、正文与「变更」diff                                                                                                                       | ✅                                                       | ✅（diff 由 files API 重建，见限制）                                         |
| PR 新建                  | 「新建 Pull Request」：标题、源分支、目标分支、正文、草稿                                                                                                                                                 | ✅                                                       | ✅                                                                           |
| PR 评论                  | 对话评论列表（每批 30 条）与「发表评论」                                                                                                                                                                  | ✅                                                       | ✅                                                                           |
| PR 评审                  | GitHub：「批准」「请求修改」「评审意见」（可附评审说明）；Gitee：仅「强制审查通过」（force）                                                                                                              | approve / request_changes / comment                      | 仅 force                                                                     |
| PR 合并                  | 仅 open 的 PR 可合并；合并前校验当前 head SHA（GitHub 把 `sha` 随合并请求提交给服务端校验；Gitee 只做合并前读时比对，存在理论 TOCTOU 窗口）；合并方式 merge / squash / rebase；可勾选「合并后删除源分支」 | ✅ 删除源分支失败会返回 warning                          | ✅ 随合并请求提交 `prune_source_branch`（`branchDeleted: null`，未单独确认） |
| PR 关闭 / 重新打开       | open 可「关闭」；closed 可「重新打开」；merged 不能评审/合并/关闭/重开                                                                                                                                    | ✅                                                       | ✅                                                                           |
| PR 状态 gate             | open → 可评审 / 合并 / 关闭；closed → 只能重新打开；merged → 只能评论（并显示「已合并」提示）                                                                                                             | ✅                                                       | ✅                                                                           |
| 只读模式                 | `writeEnabled` 非 `true` 时隐藏全部写控件，并显示只读提示（如「写操作已关闭：在插件配置中设置 writeEnabled: true 后生效」）                                                                               | ✅                                                       | ✅                                                                           |

分页：Issue 与 PR 列表每页 25 条，用「上一页」「下一页」翻页（当前页显示为「第 N 页」/ Page N）。评论每批 30 条并按「加载更多评论」追加。Milestone 列表不分页。

### HTTP 路由（供 API）

面板使用的 Host 路由都在 `/api/dsh-tracker` 前缀下，注册在 DSH 的 owner 登录态通道上（需要 DSH 登录，不另设令牌）。响应统一为 `{ "ok": true, "value": ... }` 或 `{ "ok": false, "error": { "code", "message" } }`，带 `cache-control: no-store`。

| 方法 | 路径                  | 用途                                                                                                                                                                                                                                 | 写操作   |
| ---- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| GET  | `/status`             | 账号连接状态、策略 `policy`（`writeEnabled`、`allowRepos`）与 `capabilities` 能力矩阵                                                                                                                                                | 否       |
| GET  | `/audit`              | 最近审计日志（`limit` 默认 200，最多 1000）；只读                                                                                                                                                                                    | 否       |
| GET  | `/digest`             | 周报 / 站会摘要：`days` 1–30 默认 7；GitHub Search 四节（merged / closedIssues / openedPullRequests / openedIssues）并返回 `markdown`；只读，Gitee 标 unsupported                                                                    | 否       |
| GET  | `/milestones/summary` | 跨仓库只读里程碑进度汇总（`state` = open/closed/all 默认 all）；遍历已连接平台的仓库逐个 `listMilestones`；每行含 `percent` / `overdue` / `openIssues` / `closedIssues` / `webUrl`；单仓库失败进 `errors[]` 不拖垮其余               | 否       |
| GET  | `/changes`            | 自上次查看以来的增量摘要（GitHub；`limit` 1–100 默认 20）；无游标时 `firstRun:true` 且不请求上游；返回 `since` / `items` / `counts` / `errors[]`                                                                                     | 否       |
| POST | `/changes/mark`       | 记录 lastSeen 游标（`platform` 默认 github）；只写本地 stateDir 的 `lastSeen.json`（审计 `changes.mark`），不写远端                                                                                                                  | 本地状态 |
| GET  | `/local/prefs`        | 本地仓库偏好：`{ repos: { '<dir>': { pinned, group, ignored } } }`；读 stateDir/localPrefs.json，只读                                                                                                                                | 本地状态 |
| POST | `/local/prefs`        | 更新一个本地仓库的偏好（`dir` + `pinned?` / `group?` / `ignored?`）；`dir` 未知 404，字段非法 400；只写本地状态并审计 `local.prefs`                                                                                                  | 本地状态 |
| GET  | `/local/links`        | 本地当前分支 → 远端 PR / issue 关联（`dir` 必须在本地扫描里，未知 404）；只读：GitHub 用 `pulls?state=all&head=owner:branch`，Gitee 本地过滤 `head.ref`；返回 `pulls` / `issues` / `candidateIssueNumbers` / `errors[]`、`supported` | 否       |
| GET  | `/inbox`              | 跨仓库只读「待我处理」：`limit` 1–100（默认 20）；返回 `buckets`（assigned / reviewRequested / ciFailing）与 `counts`、`errors[]`；GitHub 用 `/search/issues`，Gitee 返回 `unsupported`                                              | 否       |
| GET  | `/projects`           | 可见仓库列表（可选 `platform`、`limit`、`page`、`q`；`limit` 1–100，默认 60）；返回 `page.nextPage`；单平台失败不拖垮另一平台，结果含 `failures[]`                                                                                   | 否       |
| GET  | `/issues`             | Issue 列表：`platform`、`project`、`state`、`labels`、`milestone`、`assignee`、`q`、`page`、`limit`                                                                                                                                  | 否       |
| GET  | `/issue`              | Issue 详情（`number`）                                                                                                                                                                                                               | 否       |
| POST | `/issue/create`       | 新建 Issue                                                                                                                                                                                                                           | 是       |
| POST | `/issue/update`       | 编辑 Issue（`patch`）                                                                                                                                                                                                                | 是       |
| POST | `/issue/comment`      | 发表 Issue 评论                                                                                                                                                                                                                      | 是       |
| GET  | `/issue/comments`     | Issue 评论列表（`page`、`limit`，默认 30）                                                                                                                                                                                           | 否       |
| GET  | `/milestones`         | Milestone 列表（`state`）                                                                                                                                                                                                            | 否       |
| POST | `/milestone/create`   | 新建 Milestone                                                                                                                                                                                                                       | 是       |
| POST | `/milestone/update`   | 编辑 Milestone（`patch`）                                                                                                                                                                                                            | 是       |
| POST | `/milestone/delete`   | 删除 Milestone                                                                                                                                                                                                                       | 是       |
| GET  | `/pulls`              | PR 列表（`state`、`page`、`limit`）                                                                                                                                                                                                  | 否       |
| GET  | `/pull`               | PR 详情（`number`）                                                                                                                                                                                                                  | 否       |
| POST | `/pull/create`        | 新建 PR（`title`、`head`、`base`、`body?`、`draft?`）                                                                                                                                                                                | 是       |
| GET  | `/pull/diff`          | PR diff（`patch`；Gitee 另含 `truncated`）                                                                                                                                                                                           | 否       |
| POST | `/pull/comment`       | 发表 PR 对话评论                                                                                                                                                                                                                     | 是       |
| GET  | `/pull/comments`      | PR 对话评论列表（`page`、`limit`，默认 30）                                                                                                                                                                                          | 否       |
| POST | `/pull/review`        | 评审：GitHub `verdict` 为 `approve` / `request_changes` / `comment`（可带 `body`）；Gitee `verdict` 只能为 `force`                                                                                                                   | 是       |
| POST | `/pull/merge`         | 合并：必须带 `expectedHeadSha`；`method` 为 `merge` / `squash` / `rebase`；`deleteBranch` 布尔                                                                                                                                       | 是       |
| POST | `/pull/close`         | 关闭 PR；带 `reopen: true` 则重新打开                                                                                                                                                                                                | 是       |
| POST | `/pull/ready`         | GitHub：把 draft PR 标记为可评审（GraphQL `markPullRequestReadyForReview`）；Gitee 返回 unsupported                                                                                                                                  | 是       |
| GET  | `/tickets`            | 工单队列（`state`、`limit`）；返回 `enabled` / `policy`                                                                                                                                                                              | 否       |
| GET  | `/ticket`             | 单张工单（`id`）                                                                                                                                                                                                                     | 否       |
| POST | `/ticket/create`      | 新建工单（`platform`、`project`、`title`、`body?`、`number?`、`dir?`、`run?`）                                                                                                                                                       | 是       |
| POST | `/ticket/run`         | 运行 queued 工单（`id`），后台独立会话 + worktree                                                                                                                                                                                    | 是       |
| POST | `/ticket/cancel`      | 取消工单（`id`）                                                                                                                                                                                                                     | 是       |
| POST | `/ticket/retry`       | failed/cancelled 工单重新排队（`id`）                                                                                                                                                                                                | 是       |
| POST | `/ticket/poll`        | 扫描触发（`platform?`+`project?` 限定单仓库）                                                                                                                                                                                        | 是       |

平台写路由（Issue / PR / Milestone）都先检查 `writeEnabled === true`，再检查 `allowRepos`（非空时 `project` 必须在列表里）；不满足返回 `forbidden`（HTTP 403），不发起上游写请求。合并前会重新读取 PR 并校验 head SHA：缺失或已移动返回 `conflict`（HTTP 409），不尝试合并；Gitee 取不到 head SHA 时同样放弃合并（fail closed）。GitHub 把 `sha` 一并提交合并请求做服务端校验；Gitee 合并接口没有该参数，比对后到请求前仍有很窄的竞争窗口。`/pull/merge` 的 `closeRelatedIssue` 仅传给 Gitee（`close_related_issue`），GitHub 忽略。

## 已知限制与验证范围

- **平台**：实现 GitHub、Gitee 与工蜂（Gongfeng，默认 API base `https://git.woa.com/api/v3`，Private Token 通过 `PRIVATE-TOKEN` 头；凭据默认 `TRACKER_GONGFENG_TOKEN` / 环境变量 `GONGFENG_TOKEN`）。GitLab 与工蜂内部其他路径未实现。工蜂暂不支持：跨仓库收件箱/周报/增量摘要（返回 unsupported）、已提交评审列表、draft→ready、行内 diff 评论、合并后删源分支。**工蜂真实环境未验证**（无可用 token，只有 mock 单测）。
- **CI/check 状态**：PR 详情读取 head sha 的检查（GitHub：check-runs + legacy commit statuses；Gitee：`commits/{sha}/check-runs`，带 `pull_request_id`）。**不创建/不重跑检查**（那是 CI 服务的职责）；Gitee 的检查项依赖第三方 CI 通过 webhook + API 上报，没有就显示「无检查」。
- **行内 PR review 评论**：可列出（文件、行号、已解决）并发表。GitHub 用新文件行号 `line` + `side`；Gitee 用 diff 位置 `position`（从 1 起）——面板表单要填对，没有自动从行号换算。已提交评审列表只支持 GitHub（Gitee 无 reviews 端点，`reviews:false`）；Gitee 的整体审查仍是仅 `force`。
- **PR 相关路由**：`/pull/checks`（含 required/stale/satisfied）、`/pull/reviews`、`/pull/readiness`（只读就绪度汇总）、`/pull/review-comments`（GET）与 `/pull/review-comment`（POST，写入动作，走统一门控）；路由总数 47（含只读 `/inbox`、`/local/links`、`/changes`、`/milestones/summary`、`/digest`、`/local/prefs` 与本地状态写 `POST /changes/mark`、`POST /local/prefs`）。
- **Gitee diff**：由认证的 `/repos/{owner}/{repo}/pulls/{n}/files` 接口一次取回（`per_page=100`）并按条目 `patch` 重建统一 diff（含 `diff --git`、`---`/`+++`、hunk；Gitee 的 `patch.diff` 本身从 `@@` 开始，文件头是本地补的）。当前 Gitee 公开文档没有列出该接口的 `page` 参数，实测 `per_page`/`page` 不生效；本实现因此只取一次，返回满 100 条时标记 `truncated: true` 并显示「Gitee 的 files 接口最多返回 100 个文件，当前 diff 可能不完整」——**这是保守上限，不是对平台实际上限的保证**（若平台返回更多仍可能不完整）。二进制或过大文件没有文本 patch，只显示「Binary or too-large change: diff content omitted by Gitee」/「No textual diff returned by Gitee」等标记行。Gitee 没有把 head SHA 作为合并前置条件传入合并请求的参数，`expectedHeadSha` 只是合并前的读时比对（存在理论上的 TOCTOU 窗口）；GitHub 会把 SHA 一并提交给服务端校验。
- **合并后删除源分支**：GitHub 在合并成功后**单独** DELETE 源分支；删除失败不会把合并报成失败，而是在返回值里加 `warning` 与 `branchDeleted: false`（成功为 `branchDeleted: true`，未勾选则 `branchDeleted: false`），面板以提示条显示。若 PR 来自 fork，要删除的 head 仓库不在 `allowRepos` 白名单内时**不会删除**，同样返回 `warning` + `branchDeleted: false`（合并本身仍按已授权的 project 进行）。Gitee 把 `prune_source_branch` 随合并请求提交，返回 `branchDeleted: null`（表示未单独确认删除结果），目前没有 warning。
- **Gitee 搜索**：用 issues 接口的 `q` 参数，不像 GitHub 有独立的 Search API 语义。
- **Gitee Milestone**：新建和编辑都要求截止日期（表单会做必填校验）。
- **验证范围**：GitHub 只读路径做过真实环境冒烟（`scripts/smoke-github.mjs`、`scripts/smoke-routes.mjs`），覆盖仓库、Issue/Milestone/PR 列表、Issue 搜索、Issue/PR 评论列表、PR diff 与 `/status` 能力矩阵（重写前时期；本次重写后的 GitHub 路径只做了 mock 单测，未重新冒烟）。写操作方面，`CHANGELOG.md`（0.2.2）记录过一次真实 GitHub 建单：对 `luocheng812/dsh-panorama` 建了 13 个 Issue，并用同一 idempotencyKey 重放验证不重复（开发机 `audit.jsonl` 里 `issue.create ok` 记录可佐证）。其余写操作（编辑、评论、评审、合并、关闭/重开、新建 PR、行内评论、Milestone 写操作）**未在真实环境验证**，只有 mock fetch 单测 + jsdom UI 测试。旧版界面截图/冒烟脚本（`scripts/preview-ui.mjs`、`scripts/smoke-*.mjs`）在 TypeScript 重写中移除；本版本未重新做真实 DSH 面板走查。
- **Gitee 真实环境**：没有可用 Gitee 令牌，因此 Gitee 的认证读与全部写操作**未在真实环境验证**，只有 mock 单测；`scripts/smoke-gitee-public.mjs` 只是面向公共仓库的访客只读脚本。Gitee 令牌需用户自备。
- **技术栈**：TypeScript（strict）+ esbuild；Host 产出 `dist/host/index.js`（ESM），Client 产出 `dist/client/index.js`（IIFE，`require("react")` 由 DSH 客户端模块表提供）。
- **M2 自动化范围**：工单引擎已实现（`ticketsEnabled` 默认关闭）：可手动或按标签/@提及触发扫描入队、独立 worker 会话 + git worktree、结束后由引擎 commit 并可选开草稿 PR / 回帖。**不自动合并**，`ticketAutoPr` 只 push `ticket/<id>` 分支并开 draft PR。真实 DSH `sessionController` worker 闭环、`ticketAutoPr` 的 push + draft PR、`ticket_cancel` 与超时路径均已在真机验证（见「工单引擎」的验证状态；Gitee 工单未验证）。
- **配置生效**：改 Host 配置（profile 的 `cordis.patch.yml`）后需重启 DSH；live 进程不热更新。

## 安全边界

- 所有路由只接受 DSH owner 登录态（注册在 `connection.fetch` 的受认证通道上）。
- 参数校验：`state` 仅接受 `open` / `closed` / `all`，其它值 400 `invalid`；`page`/`limit` 必须是整数（`page` ≥ 1，`limit` 1–100），否则在任何上游调用之前返回 400 `invalid`；路径校验：`project` 通常为 `owner/repo` 两段；工蜂允许 `group/subgroup/repo` 多级路径（最多 20 段、总长 ≤ 500）。每段仅限字母、数字、`_ . -`（拒绝 `\`、`?`、`#`、空白、`%` 等会改变 URL 路径的字符——WHATWG URL 会把 `\` 当斜杠，`a\..\..\victim/repo` 曾可逃出仓库路径）；`number` 只允许字母、数字、`_`、`-`（1–64 字符，Gitee 的 `IL00OX` 等字符串编号可用）；含 `/`、`.`、空白或其它字符的 `number` 返回 400 `invalid`，在调用上游前拒绝——避免数字被直接拼进上游 URL 后穿越到其它仓库/路径（冒烟复现过 `number=1/../../../../repos/...`）。
- 令牌只来自 DSH 凭据库（`tokenRef`）、进程环境变量，或 GitHub 专用的 `gh auth token` 回退；不写入日志或界面文本，错误信息经脱敏。
- 写操作不重试（避免重复评论/重复建单）；GET 在可重试的网络/限流错误上最多重试 2 次，单次请求超时 20 秒。GitHub 用 403 表达的限流（`x-ratelimit-remaining: 0`、有 `Retry-After` 或消息含 rate limit）归类为 `rate_limited`（HTTP 429）并按 GET 重试；普通 403 权限错误仍是 `forbidden` 且不重试。
- 客户端只请求本插件自己的 `/api/dsh-tracker/*` 路由；不读取其他插件 DOM，不注入外部脚本，不写 `localStorage`。

## 开发

需要 Node.js ≥ 22。

```sh
pnpm install
pnpm run build         # esbuild：src/host/index.ts → dist/host/index.js，src/client/index.ts → dist/client/index.js
pnpm run build:check   # 校验 dist/ 与源码一致（不漂移）
pnpm run typecheck     # tsc --noEmit（严格模式）
pnpm test              # node --test "test/**/*.test.ts"（Node 24 直接运行 TS）
pnpm run lint          # eslint . --max-warnings=0
pnpm run format:check  # prettier --check .
pnpm run check         # build:check → typecheck → format:check → lint → test
pnpm run verify        # scripts/verify-package.mjs：必需文件/包元数据静态检查
```

源码在 `src/`：`shared/` 共享契约与平台元信息；`host/domain/` 纯领域逻辑；`host/services/` 应用服务；`host/platforms/` 适配器（github/gitee/gongfeng）；`host/routes/` HTTP 路由；`host/tools/` tracker 工具；`client/` React 客户端。`dist/` 是生成物、已 gitignore；`index.js` 只是稳定导出壳。`pnpm run check` 已包含 build:check，能发现 `src/` 与 `dist/` 不同步。

架构与平台契约见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)；issue → milestone → 分支/worktree → PR → 评审/CI → 合并删分支的协作流程见 [docs/ITERATION.md](docs/ITERATION.md)。

---

English version: [README.en.md](README.en.md)
