# 架构（dsh-project-hub 0.1.0）

## 分层

| 层        | 位置                                             | 职责                                                                                             |
| --------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Host 入口 | `index.js`                                       | `apply(ctx, config)`，只装配 `installRoutes`                                                     |
| HTTP 路由 | `lib/routes.js`                                  | 注册 `/api/dsh-project-hub/*` 的 owner-authenticated exact Fetch 路由；统一 JSON、错误码、写开关 |
| 平台适配  | `lib/platforms/{github,gitee}.js`                | 各自把平台响应归一为统一 Issue/Milestone/PullRequest；写操作不重试；令牌脱敏                     |
| 公共层    | `lib/platforms/{http,shared,errors,registry}.js` | fetch 封装（超时/错误分类/GET 重试）、URL/时间/用户/分页工具、错误类型、适配器注册表             |
| 配置      | `lib/config.js`                                  | 从 DSH credentials 或环境变量解析令牌；默认只读                                                  |
| Client    | `src/*.js` → `client.js`                         | 单 bundle 无构建依赖；侧栏入口 + main 整页；三视图（Issue / Milestone / PR）                     |

## 数据流

```
client.js (React) --fetch /api/dsh-project-hub/...--> lib/routes.js
                                                      |
                                              lib/platforms/registry.js
                                              /                     \
                                    github.js (api.github.com)   gitee.js (gitee.com/api/v5)
                                              \                     /
                                     lib/platforms/http.js (timeout, errors, redact)
```

## 安全边界

- 所有路由注册在 `connection.fetch.register`，只接受 owner 登录态（`/api` 共享通道自带认证）。
- 令牌只存在 DSH credentials（`tokenRef`）或进程环境变量；`redact()` 清洗任何错误文本中的 token。
- `writeEnabled=false` 时所有写路由返回 `forbidden`；写操作（POST/PUT/PATCH/DELETE）不重试。
- 客户端不读取其他插件 DOM，不注入外部脚本，不写 localStorage。
