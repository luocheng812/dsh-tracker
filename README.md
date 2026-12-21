# 项目枢纽（dsh-project-hub）

在 DeepSeek Harness 里统一管理 **GitHub 与 Gitee** 仓库的 Issue、Milestone 与 Pull Request。

> 状态：0.1.0（M0 平台适配 + M1 项目面板）。只读浏览默认开启；写操作（建/改 Issue、Milestone 增删改、PR 评论/评审/合并/关闭）必须显式打开 `writeEnabled`。

## 安装

本地目录方式（开发 / 试用）：把本目录作为插件安装到 desktop profile，重启 DSH 生效。

## 配置

在 `cordis.patch.yml`（或插件设置）里配置：

```yaml
- insert:
    - id: dsh-project-hub
      name: dsh-project-hub
      config:
        writeEnabled: false
        allowRepos: []
        github:
          tokenRef: PROJECT_HUB_GITHUB_TOKEN
        gitee:
          tokenRef: PROJECT_HUB_GITEE_TOKEN
          # apiBase: https://gitee.com/api/v5
```

- 令牌只从 DSH 凭据库（按 `tokenRef` 读取）、进程环境变量（`GITHUB_TOKEN` / `GITEE_TOKEN`）或 GitHub 的 `gh auth login` keyring（GitHub 专用回退，经 `gh auth token` 读取）取得，不写入日志、不回显在界面或错误消息里。
- 如果只配了 DSH `/api` 的登录态而没有 GitHub 令牌，仍可通过宿主已登录的 `gh` 使用 GitHub；Gitee 必须提供令牌或设置 `GITEE_TOKEN`。
- `writeEnabled` 默认 `false`；`allowRepos` 为空表示允许所有可见仓库，非空时只允许列出的 `owner/repo`。

## 当前能力

| 能力                                           | GitHub                 | Gitee                                                |
| ---------------------------------------------- | ---------------------- | ---------------------------------------------------- |
| 仓库列表 / 账号状态                            | ✅                     | ✅                                                   |
| Issue 列表（按状态/标签/里程碑/负责人/关键字） | ✅                     | ✅                                                   |
| Issue 详情 / 新建 / 修改 / 评论                | ✅                     | ✅（新建路径 `/repos/{owner}/issues`，repo 在 body） |
| Milestone 列表 / 新建 / 修改 / 删除            | ✅                     | ✅（`due_on` 必填）                                  |
| PR 列表 / 详情 / diff                          | ✅                     | ✅                                                   |
| 评论                                           | ✅                     | ✅                                                   |
| 评审                                           | 批准 / 请求修改 / 评论 | 仅「强制审查通过」（force）                          |
| 合并 / 关闭 / 重新打开                         | ✅                     | ✅                                                   |

## 已知限制

- 工蜂、GitLab 适配器尚未实现（M0 范围外）。
- 写入默认关闭；服务端拒绝并返回 `forbidden`。
- Gitee 没有 GitHub 式 review verdict；面板只提供 force。
- 真实环境冒烟：GitHub 只读已验证；Gitee 需要有效令牌后验证。
- Word/PDF 等文件不在此插件范围。

## 开发

```sh
npm install
npm run build     # src/*.js → client.js
npm test          # node --test
npm run lint
npm run format:check
npm run check
```

架构见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。
