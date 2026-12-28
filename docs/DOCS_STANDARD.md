 # 文档规范（本仓库）

 本文件定义 README 与 CHANGELOG 的写法，供 `test/server/docs.test.ts` 守卫与人工维护共同遵守。

 ## README（按 DSH 官方插件模板约束）

 官方 `dsh-doc/references/host-plugin.md` 与 `plugin-details.md` 的约束：

 - 安装步骤留在 README；`meta.description`（locale/*.json）写清能力、触发入口（精确 UI 标签）、必要限制与关闭后行为。
 - `docs/DETAIL.md` / `docs/DETAIL.zh.md` 必须恰好一行图片引用，功能说明不塞进详情页。
 - `README.md` 是中文主文档、文档索引唯一来源；`README.en.md` 与之章节一一对应；`README.zh.md` 只做中文入口跳转。

 固定章节顺序（中英一致，标题文字可本地化）：

 1. `# 项目追踪（dsh-tracker）` + 一句话定位 + 版本 + 文档导航
 2. `## 能力概览`：页签表格
 3. `## 安装`：DSH bundle 安装步骤
 4. `## 在 DSH 里使用`：每页签一小节
 5. `## 设置` + `## tracker 工具` + `## 工单引擎与 flow`
 6. `## 安全边界` + `## 验证状态`（只链接 VERIFICATION，不复述数字）
 7. `## 开发`

 细则：配置全表、action 全表、引擎实现细节**下沉**到 `docs/API.md` / `docs/ARCHITECTURE.md` / `docs/ITERATION.md`；README 只给指针与最常用项。

 ## CHANGELOG

 遵循 [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) + [Semantic Versioning](https://semver.org/)：

 - `## [Unreleased]` 恒为第一个 H2；已发布段格式 `## [X.Y.Z] - YYYY-MM-DD`，按版本降序。
 - 每个版本段内只允许这六个 H3（顺序固定）：`### Added` / `### Changed` / `### Deprecated` / `### Removed` / `### Fixed` / `### Security`；空类不写。
 - 每条一句话，**用户可感知**的变化：是什么、对谁有影响；不写内部文件名清单、测试数、实测证据、PR 号、过程叙述。测试数与证据唯一来源是 `docs/VERIFICATION.md`，发版流程唯一来源是 `docs/ITERATION.md`。
 - 统一中文；专有名词（GitHub、Gitee、worktree、PR、dryRun 等）保留原文。
 - 破坏性变更在 `### Changed` 条目以 `**破坏性**` 开头，并在正文给出迁移方式。

 守卫：`test/server/docs.test.ts` 断言上述章节顺序、H3 白名单、版本降序、README 导航与中英章节一致。
