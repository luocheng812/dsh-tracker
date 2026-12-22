# 架构（dsh-project-hub 0.2.0）

## 分层

| 层        | 位置                                             | 职责                                                                                                                                          |
| --------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Host 入口 | `index.js`                                       | `apply(ctx, config)`，只装配 `installRoutes`                                                                                                  |
| HTTP 路由 | `lib/routes.js`                                  | 注册 `/api/dsh-project-hub/*` 的 owner-authenticated exact Fetch 路由；统一 JSON、错误码、写开关与 `allowRepos`；`/status` 暴露策略与能力矩阵 |
| 平台适配  | `lib/platforms/{github,gitee}.js`                | 把平台响应归一为统一 Issue / Milestone / PullRequest / Comment；写操作不重试；令牌脱敏；声明 `CAPABILITIES`                                   |
| 公共层    | `lib/platforms/{http,shared,errors,registry}.js` | fetch 封装（超时/错误分类/GET 重试/`rawText`）、URL/时间/用户/分页工具、错误类型、适配器注册表与由声明派生的能力矩阵                          |
| 配置      | `lib/config.js`                                  | 从 DSH credentials 或环境变量解析令牌（不接受 config 明文 token）；默认只读                                                                   |
| Client    | `src/*.js` → `client.js`                         | 单 bundle 无构建依赖；侧栏入口 + main 整页；三视图（Issue / Milestone / PR）；React + jsdom UI 测试直接挂载 `client.js`                       |

## 数据流

```
client.js (React) --fetch /api/dsh-project-hub/...--> lib/routes.js
                                                      |
                                              lib/platforms/registry.js
                                              /                     \
                                    github.js (api.github.com)   gitee.js (gitee.com/api/v5)
                                              \                     /
                                     lib/platforms/http.js (timeout, errors, redact, retry)
```

## 请求与状态

- 所有列表（Issue/PR）都带 `page`；路由把 `page`/`limit` 传给适配器，统一返回 `{ items, page: { nextPage, total } }`。UI 使用 `limit=25` 与上一页/下一页；评论使用 `limit=30` 与“加载更多评论”。GitHub Search API 提供 `total_count`，据此计算 `nextPage`；其他列表以“本页已满”推断下一页。
- `GET /status` 返回 `{ accounts, problems, policy: { writeEnabled, allowRepos }, capabilities }`。`capabilities` 由适配器导出的 `CAPABILITIES` 派生（`lib/platforms/registry.js`），只列出实际实现的方法；没有单独的静态矩阵可漂移。分页：GitHub Search（有 `total`）用 `total_count`；GitHub 普通 issues 列表混入 PR，用**过滤前**的原始页长度判断有无下一页；其他平台以过滤后 items 是否满页判断；`pageOf` 的 `hasMore` 参数支持这种覆盖。错误码映射：`rate_limited` → HTTP 429；GitHub 以 403 返回的限流也归类为 `rate_limited` 并按 GET 重试；`/projects` 对每个平台单独 try/catch，失败进 `failures[]` 而不拖垮其他平台。
- 写路由统一先 `assertWriteAllowed(platform, project)`：`writeEnabled !== true` 或 `allowRepos` 非空且不包含该 `owner/repo` 时返回 `forbidden`，不触碰上游；写路由还拒绝 `Sec-Fetch-Site: cross-site`（403），并校验 issue/milestone 的标题非空（400 `invalid`）。GitHub 合并后删除源分支时，如果 PR 的 head 仓库（可能是 fork）不在 `allowRepos` 内则**不删除该分支**（返回 `warning` + `branchDeleted:false`）。
- PR 状态在适配器层也做校验：只有 open 可评审/合并/关闭；只有 closed 且未合并可重新打开；merged 只能评论。`mergePull` 必须带 `expectedHeadSha`，先 GET PR 比对 `head.sha`；缺失或不一致返回 `conflict`，不调用 merge 端点。
- GitHub 关键字搜索走 `/search/issues`（`repo:`、`is:issue`、状态/标签等限定）；无关键字时走 `/repos/{owner}/{repo}/issues` 且不发送 REST 不支持的 `q`。Gitee 走 issues 接口的 `q` 参数。
- diff：GitHub 通过统一 `createHttp` 的 `rawText` 模式请求 `Accept: application/vnd.github.v3.diff`（带超时、错误分类、脱敏与 GET 重试）；Gitee 读取一次 `/pulls/{n}/files?per_page=100`（该接口无 `page` 参数、实测分页不生效），按条目重建统一 diff（`diff --git`、rename/new/deleted、`---`/`+++`、binary/too-large 标记），满 100 条时标记 `truncated: true`（保守阈值）。
- 合并后删除源分支：GitHub 在合并成功后单独 `DELETE /git/refs/heads/{head.ref}`（使用 PR detail 里的真实 head ref/仓库），失败时返回 `warning` 与 `branchDeleted: false`；Gitee 将 `prune_source_branch` 随合并请求提交，`branchDeleted: null` 表示未单独确认。
- 评论列表：GitHub 的 issue 与 PR 对话评论都在 `/issues/{n}/comments`；Gitee 分别是 `/issues/{number}/comments` 与 `/pulls/{number}/comments`。
- 写操作（POST/PUT/PATCH/DELETE）从不重试；GET 对 429/5xx/网络错误最多重试 2 次（指数退避 + 20 秒单次超时）。

## 安全边界

- 所有路由注册在 `connection.fetch.register`，只接受 owner 登录态（`/api` 共享通道自带认证）。
- 令牌只存在 DSH credentials（`tokenRef`）或进程环境变量（GitHub 另有 `gh auth token` 回退）；`config` 里的 `github.token`/`gitee.token` 字段不再读取。`redact()` 清洗任何错误文本中的 token；Gitee 的 `access_token` 查询参数在错误 URL 中也会脱敏。
- `writeEnabled=false` 时所有写路由返回 `forbidden`，只读模式下客户端隐藏全部写控件（即使协议被手工调用也会被 Host 拒绝）。
- 客户端不读取其他插件 DOM，不注入外部脚本，不写 localStorage。
- 没有自动化执行链路（M2）：不存在事件轮询、自动建 Issue、自动修复、自动 PR 或自动合并；`autoMerge` / `viaAutomation` 这个未实现的伪开关已删除。
