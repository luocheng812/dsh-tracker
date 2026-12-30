# 验证范围

最后更新：2026-12-30（版本 0.1.3 + 未发布编排改动）。本文是**当前测试数、验证证据与未验证项的唯一来源**；README 与其他 docs 只链接到这里，不复述数字。不把未验证内容写成已完成。

## 本地自动化

| 项目 | 命令 | 结果 |
| --- | --- | --- |
| 类型检查 | `pnpm run typecheck` | 通过（strict） |
| 构建与漂移检查 | `pnpm run build`, `pnpm run build:check` | 通过，生成 `dist/host/index.js`、`dist/client/index.js` |
| Lint | `pnpm run lint` | 通过（0 warnings） |
| 格式 | `pnpm run format:check` | 通过 |
| 单测 / 集成测试 | `pnpm test` | **467 个：466 通过，1 跳过，0 失败** |
| 包元数据 | `pnpm run verify` | 通过（版本 0.1.3，icon 680 bytes） |

测试包含真实进程内路由调用、jsdom 与真实 React 挂载客户端、平台适配器的 mock fetch 测试，以及标准 bundle 合规断言、文档结构守卫、UI 复用守卫（来源标注、Switch 无障碍契约、无 Harness Client 运行时 import）、会话归档与里程碑一级页签测试、文档结构守卫（`test/server/docs.test.ts`）、native `Config` schema、`dsh.client.inject`、`README.zh.md`、样式无字面色、官方 locale namespace 与 `t` seat）。

## 已完成的真实工蜂只读验证

使用本机 DSH 凭据库中已配置的工蜂令牌（`git.woa.com`，账号 `@klausluo`），通过已安装插件的 `tracker` 工具和路由处理器进行了只读调用，未输出令牌。

| 场景 | 结果 |
| --- | --- |
| `status` | `gongfeng: 已连接 @klausluo · host git.woa.com`，无 problem |
| 项目列表 / 搜索 | 返回大量可见仓库；覆盖 2 段与多级 group 路径 |
| 多级 group 项目 `fullm-data-access` | 修复路径校验后正常列出 Issue / MR；MR 列表返回 #5 / #4 / #3 |
| Issue 详情 | `lct-llm/devbuddy/fullm-eva-agent #1` 读取成功 |
| MR 列表 / 详情 | `fullm-eva-agent !6` 读取成功，识别 draft，head SHA 来自 `source_commit` |
| MR diff | `!6` 返回 362,205 字符真实补丁，head SHA 与详情一致 |
| 评审列表 | `!6` 返回 1 条 `APPROVED` |
| CI checks | `!6` 返回 2 项（pending + failure）；无 CI 数据的已合并 MR `!5` 返回 `state: none`、0 项 |
| readiness | `!6` 正确给出 `draft`、`checks-failure` 等建议项 |
| `unsupported` 路径 | inbox / digest / changes 返回 `unsupported`；行内评审评论返回 `unsupported` |
| 写门控（不写上游） | 非白名单仓库返回 403 `allowRepos`；issue / MR 评论、review、新建 issue / PR 的 `dryRun: true` 均返回计划且 `executed: false` |

本轮真机读到的问题已修复并补单测（0.1.1）：

1. **多级 group 路径被拒**：路由、工具、工单与设置校验原先只接受 `owner/repo`。现由 `src/shared/project-path.ts` 统一处理，工蜂最多 20 段、总长 ≤ 500；GitHub / Gitee 保持严格两段。
2. **展示链接出现 `%2F`**：API 使用编码路径，但人看的链接应使用可读路径；`mapIssue` / `mapPull` / `mapMilestone` 已修正。
3. **无 CI 数据返回 404 被误报**：`commit check data not found` 现在映射为 `state: none`、0 项检查，readiness 报 `checks-none`；MR head SHA 从 `source_commit` 读取。

## GitHub 真实只读冒烟（TS 重写版本）

`node scripts/smoke-github-readonly.mjs`：用 GitHub CLI keyring 的 token 走插件自身路由处理器，只读调用 `/status`、`/projects`、`/issues`、`/milestones`、`/pulls`。实测 `github:luocheng812` 已连接、problems 0、可见仓库 18 个、issues 10、milestones 1、pulls 28，全部 200、`ok: true`。不写上游。

## 真实 DSH 窗口的 UI 观测（Level 4，只读）

通过 CUA 无障碍树在运行中的 DSH 窗口读到侧栏固定入口「项目追踪」按钮及插件侧栏结构（未激活窗口、未使用系统输入）。`screenshot` 两次因 `WINDOW_CHANGED`（窗口捕获期间尺寸变化）未拿到截图，因此**没有做像素级视觉复核**；设置页逐项图形走查仍需用户配合。

## v0.1.3 闭环补齐的本地证据

- `test/tickets/tickets.test.ts`：CI 等待闸成功 / 失败只记 warning 不翻 `done` / `dryRun` 跳过 / 取消中止 / 超时有界与 `timedOut` / 配置边界 / `baseRef` 合法与非法回落（8 例）。GitHub 适配器的 `getPullChecks` 用 `fetchImpl` stub，另有 fake adapter 覆盖 timeout 分支。
- `test/server/tools.test.ts`：flow 新阶段与 CI 汇总、`baseRef` 工具透传与拒绝；`test/server/settings.test.ts` / `test/client/settings-ui.test.ts`：三个新配置键的读 / 校验 / 保存 / UI。
- 路由仍 48 条、`tracker` action 仍 41 项（新增的是既有 action 的可选 `baseRef` 参数）。

## 未验证项

- **工蜂真实写操作**：评论、评审、合并、新建/编辑 issue / milestone、工单 push 与回帖均未在真实环境执行（当前是只读配置；写路径仅 mock 单测与真实只读下的 dry-run / 门控验证）。
- **GitHub 真实写操作 / Gitee 本版本真实调用**：GitHub 只读链路已真实冒烟（见上），写操作仅 mock 单测与 dry-run / 门控验证；Gitee 无可用令牌、整平台未真实调用。
- **CI 等待闸的真实远端轮询**：仅 mock fetch / fake adapter 覆盖，未在真实 PR 上跑满超时；`runTicket` 全链路 60 秒超时未端到端执行。
- **TS 重写后的真实 DSH worker 工单闭环**：工单引擎逻辑有单测；但 0.1.x 重写版本没有重新执行真实 DSH worker 会话 + worktree + autoPr 的端到端验证。此前重写前 JS 版本记录过一次真实流程，但不能当作当前版本的验证结果。
- **DSH 设置页图形走查**：只读观测到侧栏入口存在，未逐项操作真实界面（窗口正在使用且截图受 WINDOW_CHANGED 限制）；设置逻辑有路由级与 jsdom 测试。
- **旧版内容**：重写前的 UI 截图、旧 JS 版本的路由/脚本已验证过，但相关截图已删除，旧脚本不在当前仓库中。

## 相关文档

- 文档索引以 [README](../README.md) 的「文档导航」为准。