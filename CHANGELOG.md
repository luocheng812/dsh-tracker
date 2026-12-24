# Changelog

All notable changes to dsh-tracker, following [Semantic Versioning](https://semver.org/). The TypeScript rewrite starts a fresh version line at **0.1.0**; the earlier JavaScript project's history and tags are intentionally not part of this repository's history (they remain in a local backup bundle outside the repo).

## Unreleased

### Changed — 标准 DSH bundle 合规加固

- **官方 locale 服务**：`src/client/i18n.ts` 不再靠 `document.documentElement.lang` 自己判语言；`src/client/App.ts` 的 client factory 声明 `inject: ['slots', 'layout', 'locale']`，用 `ctx.locale.register('dshTracker', { zh, en })` 注册字典、`ctx.locale.bind` 绑定 `t`，4 个 slot 注册都带 `locale: 'dshTracker'`（框架注入 `t` seat 并在语言切换时刷新）；`locale/change` 事件同步 `locale.tag`，`isEnglish()` 走官方活动语言。
- **native `Config` schema**：新增 `src/host/config.ts`（schemastery `z.object`，`writeEnabled` / `agentWrites` / `dryRun` 带默认值与类型校验），从 `src/host/index.ts` 与 `index.js` 导出；`package.json` 增加 `peerDependencies['@deepseek-ai/schemastery'] = '>=3.20.0 <4'`，esbuild host bundle 将其标为 external（DSH 安装/ profile 已提供）。DSH 在激活时用 `Config['~standard'].validate` 校验 profile 行，未知键由 schemastery object 保留。
- **`dsh.client.inject`**：声明 `@deepseek-ai/dsh-client-locale`、`-ui-layout`、`-ui-renderer`、`-ui-sidebar`、`-ui-settings`（与本机 dsh-panorama 同款），确保 locale 基础设施先于本插件激活。
- **样式只用主题 token**：`src/client/styles.ts` 去掉 `var(--dsw-alias-*, #xxx)` 的字面回退与 `#8a63d2`、`#2da44e` 等字面色；成功/失败/待定/合并色改用 `--dsw-alias-state-*` 与派生 `--dtr-*`。
- **交付文档**：新增 `README.zh.md` 中文入口并加入 `package.json#files`（用户级工程规范要求）。
- **测试**：`test/client/harness.ts` 增加官方 `ctx.locale` 替身；新增 2 个用例（官方 locale namespace/字典生效、native Config 与打包合规），总 355 tests。

### Fixed

- **CI 的 `build:check` 在干净 checkout 上必然失败**：`dist/` 被 `.gitignore` 忽略，CI 里 `pnpm run check` 第一步 `build:check` 找不到 bundle。CI 现在先跑 `pnpm run build` 再跑 `check`（4 个矩阵 job 同样修复）。
- **CI 的 `pnpm pack --dry-run` 在 pnpm 10 上不存在**：仓库的 `packageManager` 是 pnpm@10.12.4（`pack` 不接受 `--dry-run`），改成 `npm pack --dry-run`。
- **工蜂自动 PR 测试假设初始分支为 `main`**：`git init` 受本机 `init.defaultBranch` 影响（本机是 `master`），测试现固定 `git init -q -b main`。

## 0.1.1 (2026-12-24) — Gongfeng nested groups and live-read fixes

### Fixed

- **Gongfeng nested group projects.** Real Gongfeng repositories usually live under multi-level groups (for example `gTenpayLctTeam/customer-service/fullm-biz/fullm-data-access`), but every route, tool action, ticket and settings field validated only `owner/repo`. Project paths are now validated by the shared `src/shared/project-path.ts` with `PLATFORM_META[*].nestedGroups` (Gongfeng: up to 20 segments, total length ≤ 500; GitHub/Gitee stay exactly two segments). Fixed at: HTTP routes (`splitProject`), tracker tool, ticket creation/flow/poll, `allowRepos`, `ticketRepos`, and the settings UI. Unsafe segments (`.`, `..`, backslash, `?`, `#`, whitespace, `%`) are still rejected at every depth.
- **Human-facing Gongfeng links.** API requests need the percent-encoded project path (`group%2Frepo`), but fallback web links reused it and showed `%2F` in the UI/tool output. `mapIssue` / `mapPull` / `mapMilestone` now build links from the readable path.
- **Gongfeng MR head SHA.** Gongfeng's MR payload exposes `source_commit` (no `sha`); `resolveHeadSha` now reads it, so CI checks and readiness use the real head SHA without an extra lookup.
- **No-CI 404 handling.** Gongfeng returns 404 `commit check data not found` for commits without statuses (e.g. merged MRs). `getPullChecks` now treats that as zero checks (`state: 'none'`), so readiness reports `checks-none` instead of misleading `checks-missing`.

### Verification

- Local: typecheck, build, lint, Prettier, 353 tests (352 pass, 1 skipped) and package verify pass.
- Live Gongfeng read-only smoke with the configured credential: `/status`, project list/search, nested-group issue/MR lists, issue/MR detail, MR diff, comments, review list, CI status, readiness, and documented `unsupported` paths (inbox, digest, changes, inline review comments). Write-gate and dry-run validation were also exercised without any upstream write.
- Not verified: any real Gongfeng write (comments, reviews, merges, issue/milestone edits) and the GitHub/Gitee live endpoints (mock tests only); the DSH settings UI was not walked visually.
## 0.1.0 (2026-12-24) — TypeScript dsh-tracker with GitHub, Gitee and Gongfeng（工蜂）

First release of the rewritten TypeScript codebase. There is no prior 0.x line to upgrade from in this history.

### Highlights

- **TypeScript (strict) project.** All source lives in `src/`: shared contracts/metadata (`src/shared/`), pure domain logic (`src/host/domain/`), application services (`src/host/services/`), platform adapters (`src/host/platforms/`), HTTP routes (`src/host/routes/`), the `tracker` tool (`src/host/tools/`) and the React client (`src/client/`).
- **Layered architecture with one-way dependencies.** `routes → services/domain → platforms → fetch`; the ticket engine and the tracker tool call the same `services/platform-actions` functions as the HTTP routes, so validation, write gates (`writeEnabled` + `allowRepos`), `dryRun`, idempotency and audit are shared without any service importing the HTTP layer. Client only calls `/api/dsh-tracker/*`.
- **Data-driven platforms.** `src/shared/platforms-meta.ts` drives settings, token resolution, `allowHosts`, local git remote recognition, ticket/flow validation, tool schema and the client UI. Adding a platform needs one metadata entry + one adapter + one registry line.
- **Gongfeng（工蜂，git.woa.com）adapter.** Tencent Gongfeng REST API v3, default base `https://git.woa.com/api/v3`, `PRIVATE-TOKEN` header, credential ref `TRACKER_GONGFENG_TOKEN` / env `GONGFENG_TOKEN`. Supports projects, issues, milestones, merge requests (list/detail/create/diff/comment/review/merge/close/reopen), commit-status CI checks, readiness and the MR review list. Not supported: cross-repo inbox/digest/changes (reported `unsupported`), inline diff comments, draft→ready, post-merge branch deletion.
- **DSH plugin bundle conventions kept.** `index.js` is a stable shim exporting the esbuild bundle in `dist/host/index.js`; `dist/client/index.js` is an IIFE registered through the DSH client module loader; `cordis.patch.yml`, `locale/*.json` (meta.title/description/detail), `icon.svg`, `docs/DETAIL.md`, `docs/preview.svg` follow DSH plugin rules. `dist/` is generated and git-ignored; `pnpm run build:check` detects drift.
- **Tests and gates.** 349 tests across `test/{platforms,domains,server,tickets,flows,client}` (348 pass, 1 skipped without a `gh` login); `pnpm run check` = build:check → typecheck → format:check → lint → test; `pnpm run verify` checks package metadata/exports.

### Features (carried over from the pre-rewrite JS implementation)

- Local git dashboard (read-only): branches, uncommitted changes, ahead/behind, attention rules, per-repo pin/group/ignore preferences, branch ↔ PR/issue links.
- GitHub and Gitee adapters: issues, milestones, pull requests, reviews, inline review comments, CI checks, readiness, write operations through a single governance gateway.
- Ticket engine (opt-in via `ticketsEnabled`) and minimal flow: issue → ticket → worker session + git worktree → verification → draft PR → result comment; never auto-merges.
- Cross-repo read-only views: inbox, lastSeen changes digest, milestone progress summary, weekly/standup digest.
- Settings page in DSH Settings, runtime skill, and the `tracker` agent tool (read + gated write + ticket actions).

### Verification and limits

- Verified locally: typecheck, build, lint, Prettier, 349 tests, package verify, and a dry-run package inspection.
- Not verified: live GitHub/Gitee/Gongfeng requests in this rewrite (mock-fetch unit tests only; the Gongfeng adapter has not been smoke-tested against a real token), and a real DSH panel walkthrough after restart.
- The stale pre-rewrite screenshots formerly under `docs/screenshots/` were removed in the docs cleanup; current docs contain only the DSH detail illustration `docs/preview.svg`.

## Release process

1. Features and fixes land on `main` with conventional commit messages; feature commits do not change `package.json#version`.
2. A release commit only bumps `package.json`, adds the dated CHANGELOG section and updates the README version line; then create an annotated tag `vX.Y.Z`.
3. Run `pnpm run check && pnpm run verify` before tagging and push `main` and the tag together.
## 0.1.1 (2026-12-24) — Documentation cleanup

- Rewrote README.md and README.en.md around the current feature set (local git, remote issues/PRs, inbox, review, tickets, tracker tool, settings, security, verification). Removed stale issue-number narrative and old release notes.
- Added docs/API.md (47 routes) and docs/VERIFICATION.md (local checks, live Gongfeng read-only evidence, unverified items); rewrote docs/ARCHITECTURE.md and docs/ITERATION.md for the current layers, adapters and workflow.
- Removed docs/screenshots/ (pre-rewrite UI captures that no longer matched the plugin). docs/DETAIL*.md still point at docs/preview.svg.
- Updated locale meta descriptions and tool/skill wording for current Gongfeng read support and ticket read gating.
