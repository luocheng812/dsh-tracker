/** Runtime skill that teaches DSH's agents what this plugin can do and how to call it. */
export const SKILL_NAME = 'project-hub'
export const SKILL_DESCRIPTION =
  "Use the project_hub tool for this machine's git repositories and GitHub/Gitee issues, milestones, pull requests, CI checks and inline review comments: read local dirty/unpushed state, PR review feedback or CI status, and answer where the Project board (项目看板) plugin is configured."

export const SKILL_CONTENT =
  "# 项目看板（dsh-project-hub）\n\n本机的项目看板插件：默认页「我的项目」读本地 git 仓库状态；「远端 Issue / PR」页签读 GitHub/Gitee 的 issue、milestone、PR、CI 检查与行内评审评论；设置页配令牌、写策略与 localRoots。\n\n## 什么时候用\n\n- 用户问「我的项目有什么没提交 / 没推送」「哪些仓库需要处理」→ `project_hub` 的 `local` 或 `local_repo`。\n- 用户问「有哪些 issue / PR 要处理」「这个 PR 的 CI 过了吗」「这条评审评论说了什么」→ `issues`、`issue`、`pulls`、`pull`、`pull_checks`、`pull_review_comments`、`milestones`。\n- 用户问「项目看板在哪配置 / 令牌填哪」→ DSH 设置 →「项目看板」，或 插件 → 项目看板 →「配置 dsh-project-hub」；配置落在 profile 的 `cordis.patch.yml` 的 `dsh-project-hub` 行。\n\n## `project_hub` 工具（只读）\n\n先 `action: 'status'` 看已连接账号与写策略，再选 action：\n\n| action | 必填 | 说明 |\n|---|---|---|\n| `status` | — | 已连接平台、写策略、能力矩阵 |\n| `projects` | — | 可见 GitHub/Gitee 仓库（platform 可选） |\n| `issues` | — | issue 列表（platform/project/state/labels/q/assignee/milestone/page） |\n| `issue` | platform, project, number | 单 issue + 评论 |\n| `pulls` | platform, project | PR 列表（state/page） |\n| `pull` | platform, project, number | 单 PR 详情 + 对话评论 |\n| `pull_checks` | platform, project, number | 该 PR head 提交的 CI 检查与汇总状态 |\n| `pull_review_comments` | platform, project, number | 行内评审评论（文件、行号、是否已解决） |\n| `milestones` | platform, project | 里程碑 |\n| `local` | — | 本地 git 仓库快照（dir 可精确过滤一个仓库） |\n| `local_repo` | dir | 单仓库详情（变更文件、未推送提交、最近提交、分支） |\n\n`project_hub` 工具永远只读：不会新建/修改 issue、PR、评论，也不会 commit/push。写操作只能由用户在面板按钮上显式触发（受 `writeEnabled` / `allowRepos` 约束）。\n\n## 注意\n\n- 令牌在 DSH 凭据库（`PROJECT_HUB_GITHUB_TOKEN` / `PROJECT_HUB_GITEE_TOKEN`），不在配置里；不要再问用户要明文令牌。Gitee 需要用户自备个人访问令牌（仓库、issue、PR 权限）。\n- Gitee 的行内评论 `position` 是 diff 位置（从 1 起按 diff 行计），不是文件行号；GitHub 用 `line`（新文件行号）。发之前确认 `path`。\n- GitHub 的 CI 来自 check-runs + legacy commit statuses；Gitee 来自 `commits/{sha}/check-runs`（需要仓库管理员权限的第三方应用才会产生检查项）。\n- 本地页只读 git；打开「我的项目」不会调用 GitHub/Gitee，切到「远端 Issue / PR」才触网。\n\n## 配置（写在哪）\n\n`C:\\Users\\Administrator\\.dsh\\profiles\\desktop\\cordis.patch.yml` 的 `- id: dsh-project-hub` 行：`writeEnabled`、`dryRun`、`allowRepos`、`allowHosts`、`localRoots`，以及 `github`/`gitee` 的 `enabled`/`tokenRef`/`apiBase`。界面、工具与设置页读同一份配置。\n"

export function registerProjectHubSkill(skills) {
  if (!skills || typeof skills.register !== 'function') return null
  return skills.register({
    name: SKILL_NAME,
    description: SKILL_DESCRIPTION,
    source: 'runtime',
    provider: 'dsh-project-hub',
    content: SKILL_CONTENT
  })
}
