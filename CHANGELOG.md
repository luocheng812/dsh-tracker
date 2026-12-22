# Changelog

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
