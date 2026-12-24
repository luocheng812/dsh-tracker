# Project tracker (dsh-tracker)

> Source: https://github.com/luocheng812/dsh-tracker · Issues: https://github.com/luocheng812/dsh-tracker/issues

Browse and manage issues, milestones and pull requests for **GitHub and Gitee** repositories from one DeepSeek Harness (DSH) panel.

Current version: **0.4.0**. After installation, open it from the DSH sidebar entry **Project tracker** (Chinese UI: 「项目追踪」). The default page is **My projects** (local git repositories); the **Remote issues / PRs** tab is the GitHub/Gitee issue milestone PR layer.

> Writes are off by default. The plugin is read-only until you explicitly set `writeEnabled: true` in the profile's `cordis.patch.yml` (subject to `allowRepos`). In read-only mode the panel hides every write control and the Host's write routes answer `forbidden`.

## Screenshots

**Default page: My projects (local git)**

![My projects (light)](docs/screenshots/local-home-light.png)

![My projects (dark)](docs/screenshots/local-home-dark.png)

![My projects (narrow)](docs/screenshots/local-home-narrow.png)

**Remote issues / PRs**

![Main page (light)](docs/screenshots/home-light.png)

![Issue detail](docs/screenshots/issue-detail-light.png)

![New issue form](docs/screenshots/new-issue-light.png)

![Main page (dark)](docs/screenshots/home-dark.png)

![DSH Settings → Project tracker](docs/screenshots/settings-light.png)

> Rendered from the real `client.js` (React + jsdom + mocked Host API) and headless Chrome by `scripts/preview-ui.mjs`. More: `docs/screenshots/` (`home-narrow.png`, `milestones-light.png`, `pull-detail-light.png`, `settings-dark.png`).

## Default page: My projects = your local git repositories

The first screen is **local git state**, not a remote issue table (read-only):

- Five stat cards: local repos, needs you (repos matching the attention rules; by default dirty or unpushed), uncommitted, unpushed, no upstream.
- Left list: defaults to "Needs attention" with All / Uncommitted / Unpushed filters; each row shows repo name, branch, platform, dirty/ahead/behind counts, last commit date and subject. Filter by name, path or owner/repo.

### Review tab: cross-repo read-only milestone progress summary (#33)

The top **Review** tab starts with a cross-repo milestone progress summary from `GET /api/dsh-tracker/milestones/summary`:

- Walks the visible repositories of the connected platforms (`listProjects`) and calls `listMilestones({state:'all'})` per repository; each row is `{ platform, project, number, title, state, dueOn, openIssues, closedIssues, total, percent, overdue, webUrl }`. `percent` = `round(closed/total*100)` and is **0 when total is 0** (never a fake 100%); `overdue` is true only for open milestones whose `dueOn` is in the past.
- Sort: overdue first → open first → due date ascending. Returns `{ generatedAt, state, items, counts:{open,closed,overdue,total}, errors[] }`; one failed repository/platform goes into `errors[]` (`platform`/`project`/`code`/`message`) without hiding the rest; `state=open|closed|all` (default all) is filtered locally; an invalid state returns 400 `invalid`.
- UI: all / open / closed filter, progress bar, overdue badge, external link (new tab), refresh, error hint and a read-only note.
- The tracker read action `milestone_progress` (optional `state`) returns the same summary as Markdown.

The same tab also starts with the **weekly / standup digest (#34)**: `GET /api/dsh-tracker/digest?days=7` (`days` 1–30, default 7) uses GitHub Search for the last N days in four sections — `merged` (`is:pr is:merged author:@me merged:>=date`), `closedIssues` (`is:issue is:closed assignee:@me closed:>=date`), `openedPullRequests` (`is:pr author:@me created:>=date`), `openedIssues` (`is:issue author:@me created:>=date`). It returns `{ days, since, until, generatedAt, sections, counts, errors[], markdown }`; `markdown` is ready to copy into a standup. A failed query is recorded in `errors[]` without hiding the other sections; Gitee reports `unsupported`. The UI offers 7 / 14 / 30 days, a read-only Markdown preview and **Copy Markdown** (browser clipboard only, no Host write request). The tracker read action `digest` (optional `days`) returns the same Markdown.

### Attention rules (#3, configurable)

By default **only** uncommitted changes and unpushed commits need attention (unchanged, quiet by default). In **DSH Settings → Project tracker → Attention rules** you can enable three more rules:

| Key                        | Default | Meaning                                                                        |
| -------------------------- | ------- | ------------------------------------------------------------------------------ |
| `localAttentionBehind`     | `false` | `behind > 0` (local behind upstream) also needs attention                      |
| `localAttentionNoUpstream` | `false` | a repo with no upstream also needs attention                                   |
| `localAttentionStaleDays`  | `0`     | when `> 0`, last commit ≥ N whole days ago needs attention (0 = off; max 3650) |

The Host computes the rules in `GET /local` and returns `repos[].attention = { needs, reasons[], staleDays }`, `counts.attention` and `attentionPolicy`; `tracker` `local` / `local_repo` outputs carry the same policy, reasons and count. The UI filters "Needs attention" by `attention.needs` and shows reason badges (behind upstream / no upstream / stale N days); an older Host without `attention` falls back to dirty||ahead. All switches/thresholds are editable in Settings, validated in `describeSettings`/`parseSettingsUpdate` and persisted to the profile config.

- Right detail: uncommitted changes (per file M/A/D/R/NEW + add/remove line counts), unpushed commits, recent commits, branches and the remote URL.
- **Quick actions (#2)**: the detail header has **Copy path** (browser clipboard; a manual-select hint if it fails) and **Open in file manager**. The latter only calls DSH's official client capability `ctx.remote.desktopFiles.open({ path: repo.dir })` (requires `remote.desktopFiles`; without it the button reports unsupported and copy still works). Both are pure view actions: **no Host write request, no network, read-only scan unchanged**. There is no "open terminal" button (no reliable cross-platform host capability). "Open remote issues / PRs" switches to the Remote tab and selects the same owner/repo when connected.
- **Pin / group / ignore repositories (#35, local prefs)**: `GET /api/dsh-tracker/local/prefs` returns `{ repos: { '<dir>': { pinned, group, ignored } } }`; `POST /api/dsh-tracker/local/prefs` partially updates one repo with `{ dir, pinned?, group?, ignored? }` (`group: ''` clears; `dir` must come from the local scan, unknown 404; unknown fields or wrong types 400). Preferences only go to the local `stateDir/localPrefs.json` (temp+rename, audited as `local.prefs`) — **no remote write, not gated by `writeEnabled`/`agentWrites`**. UI: the repo detail has Pin / Ignore / a group input + Save; in the list pinned repos sort first, a group filter narrows the list, ignored repos are hidden by default and can be revealed with "Show ignored"; "All groups" resets.
- **Current branch links (#29, read-only, on demand)**: the local detail pane has a "Current branch links" section; clicking **Find links** calls `GET /api/dsh-tracker/local/links?dir=...` (never auto-fetches, so "no network by default" still holds). It matches PRs by the local `branch` exactly (GitHub: `pulls?state=all&head=owner:branch`; Gitee filters `head.ref` locally on the returned page), then takes candidate issue numbers from the branch name (`feat/26-inbox` → #26) and from closing refs (`Closes` / `Fixes` / `Resolves #N`) in matched PR bodies and reads them with `getIssue`. Returns `pulls` / `issues` / `candidateIssueNumbers` / `errors`, rendered as external links; a missing remote, disconnected platform, detached HEAD or an unknown issue number gives a clear empty/error state instead of invented rows. Read-only, no write buttons.
- `localRoots` setting (DSH Settings → Project tracker → Local scan roots): one absolute directory per line; empty means auto-discover from the DSH workspace list and their parent directories. Scanning is one level deep; never recursive over the disk.
- **No network by default**: GitHub / Gitee APIs (`/status`, `/projects`) are only called after you open the "Remote issues / PRs" tab; "My projects" reads local git only, so slow networks or a dead token cannot hold up the local view.
- **Errors are surfaced**: a failed remote load shows "Could not load repositories — click Refresh to retry" in the list area; with no repository selected the detail pane says "Choose a repository on the left…".
- On 2026-12-23 01:00 this machine auto-discovered **20 repos** from DSH workspaces (3 dirty, 2 ahead, 2 without upstream); with localRoots configured it showed all **24** (including the DSH plugin repos and Obsidian vaults). The `local-home-*` screenshots render those real repositories.

## Install

This is a DSH bundle: `package.json` declares `dsh.bundle.patch`, `cordis.patch.yml` inserts the Host plugin row, and `client.js` supplies the sidebar entry and main page.

1. Keep this directory at a stable location (the desktop app records local directories as a `link:` dependency in the `desktop` profile; moving or deleting the directory uninstalls it).
2. In DSH's Plugin Manager, add this directory as a **local directory** bundle to the `desktop` profile (or use `plugin_manager` `install_bundle` with the absolute directory as `target`).
3. Restart DSH so the Host and Client load.
4. Open **Project tracker** in the DSH sidebar and check the account status and the read-only / writable indicator at the top.
5. Open **DSH Settings → Project tracker** to enter GitHub / Gitee tokens and set the write policy.

The plugin's bundled `cordis.patch.yml` only contains an insert row (`id: dsh-tracker`, `name: dsh-tracker`, no `config`). To configure it, override the row by `id` in your **profile's** `cordis.patch.yml` — see below.

## Settings page (inside DSH Settings)

There are two entry points to the same configuration page:

1. **Plugins → (Installed) dsh-tracker → "Configure dsh-tracker"** — the Configure control on the plugin's official page;
2. **DSH Settings (Ctrl+, or the "Settings" control at the bottom of the sidebar) → "Project tracker"** in the left navigation.

That page is the plugin's complete configuration surface:

- **Account tokens**: one password field each for GitHub and Gitee. Saving stores the value in the **DSH credential store** (default refs `TRACKER_GITHUB_TOKEN` / `TRACKER_GITEE_TOKEN`). The page only shows configured / not configured, the source (DSH credential store / environment) and the provider's masked preview (`ghp_…abcd`); the full token is never echoed and the field is cleared after saving. **Clear token** removes the stored value (an environment fallback may then apply again).
- **Write policy**: `writeEnabled` (off by default), `dryRun`, `allowRepos` (one `owner/repo` per line, empty = unlimited) and `allowHosts` (one hostname per line).
- **Local scan roots (`localRoots`)**: one absolute directory per line; empty = DSH workspaces auto-discovery.
- **Advanced** (collapsed): `github.enabled` / `gitee.enabled`, `github.tokenRef` / `gitee.tokenRef`, `github.apiBase` / `gitee.apiBase` and `github.ghCommand`.
- **Saving**: policy fields are written back to the profile through the official `configEditor.edit()` (never by hand-editing YAML) and the plugin reloads with the new policy. Saving only a token never triggers a config reload. Every save appends a `settings.update` audit entry with field names only.
- You can still write the same values by hand in the profile's `cordis.patch.yml` (next section). `stateDir` is not editable from the page; use the `TRACKER_STATE_DIR` environment variable or the config block.

| Field                                | Default                                        | Meaning                                                                                                                         | Editable in Settings             |
| ------------------------------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `writeEnabled`                       | `false`                                        | Allow write operations                                                                                                          | yes                              |
| `dryRun`                             | `false`                                        | Writes only return a plan                                                                                                       | yes                              |
| `allowRepos`                         | `[]`                                           | Writable repositories allowlist                                                                                                 | yes                              |
| `allowHosts`                         | `[]`                                           | Extra API host allowlist                                                                                                        | yes                              |
| `github.enabled` / `gitee.enabled`   | `true`                                         | Enable a platform                                                                                                               | yes                              |
| `github.tokenRef` / `gitee.tokenRef` | `TRACKER_GITHUB_TOKEN` / `TRACKER_GITEE_TOKEN` | Credential reference names                                                                                                      | yes                              |
| `github.apiBase` / `gitee.apiBase`   | official API                                   | Custom API base                                                                                                                 | yes                              |
| `github.ghCommand`                   | auto-detected                                  | Executable for the `gh auth token` fallback                                                                                     | yes                              |
| `localRoots`                         | `[]`                                           | Local project scan roots (one absolute path per line)                                                                           | yes                              |
| `localAttentionBehind`               | `false`                                        | `behind > 0` also counts as needing attention                                                                                   | yes                              |
| `localAttentionNoUpstream`           | `false`                                        | no upstream also counts as needing attention                                                                                    | yes                              |
| `localAttentionStaleDays`            | `0`                                            | ≥ N days since last commit needs attention (0 = off, max 3650)                                                                  | yes                              |
| `ticketsEnabled`                     | `false`                                        | Enable the M2 ticket engine                                                                                                     | yes                              |
| `ticketAutoRun`                      | `false`                                        | Start the worker as soon as a trigger queues a ticket                                                                           | yes                              |
| `ticketAutoPr`                       | `false`                                        | Push the ticket branch and open a draft PR (body includes `Closes #N`)                                                          | yes                              |
| `ticketCleanup`                      | `false`                                        | After done, remove the worktree + local ticket branch (unpushed commits without a PR are kept)                                  | yes                              |
| `ticketVerifyCommand`                | empty                                          | Optional pre-commit acceptance command run in the worktree (e.g. `pnpm run check`); non-zero → ticket failed, no commit/push/PR | yes                              |
| `ticketVerifyTimeoutSec`             | `600`                                          | Acceptance command timeout in seconds (10–3600)                                                                                 | yes                              |
| `ticketLabels`                       | `[]`                                           | Label triggers                                                                                                                  | yes                              |
| `ticketMentions`                     | `[]`                                           | @mention triggers                                                                                                               | yes                              |
| `ticketRepos`                        | `[]`                                           | Repos scanned for triggers                                                                                                      | yes                              |
| `ticketPreset`                       | `standard`                                     | Worker session preset                                                                                                           | yes                              |
| `ticketTimeoutSec`                   | `1200`                                         | Worker timeout in seconds                                                                                                       | yes                              |
| `stateDir`                           | `%LOCALAPPDATA%\\dsh-tracker`                  | Audit / idempotency directory                                                                                                   | no (yaml or `TRACKER_STATE_DIR`) |

## "Waiting on me" tab: cross-repo read-only inbox (#26)

The top **Waiting on me** tab calls `GET /api/dsh-tracker/inbox` and aggregates three cross-repo buckets (read-only, no write buttons):

| Bucket             | Meaning                         | GitHub Search query                       |
| ------------------ | ------------------------------- | ----------------------------------------- |
| Assigned to me     | open issues assigned to me      | `is:issue is:open assignee:@me`           |
| Review requested   | open PRs requesting my review   | `is:pr is:open review-requested:@me`      |
| My PR — CI failing | my open PRs whose CI is failing | `is:pr is:open author:@me status:failure` |

- Response `value = { generatedAt, items, buckets: { assigned, reviewRequested, ciFailing }, counts: { assigned, reviewRequested, ciFailing, total }, errors }`. Each entry has `{ bucket, kind: 'issue'|'pr', platform, project, number, title, state, isDraft, author, url, updatedAt, labels }`; `project` is taken from the Search result's `repository_url`. `limit` is 1–100 (default 20, applied per query); invalid values return 400 `invalid`.
- The three queries are independent: if one fails it is recorded in `errors[]` (`{ platform, bucket, code, message }`) and the other buckets still return; no placeholder entries are invented.
- **Gitee has no equivalent cross-repo search**: no request is made, the platform is reported as `errors[]` with `code: 'unsupported'`, and nothing is fabricated.
- UI: the top "Waiting on me" tab (Chinese 「待我处理」) renders the three buckets with an empty state and a read-only note; rows are links opening GitHub in a new tab; Refresh re-fetches. No assign / review / merge buttons.

## "What changed since I last looked" (#31, read-only digest + local cursor)

The top of the "Waiting on me" tab has a "What changed since I last looked" strip driven by `GET /api/dsh-tracker/changes`:

- **First run** has no `lastSeen` cursor → `firstRun: true`, an empty digest and **no upstream call**. Clicking **Mark as seen** (or `POST /api/dsh-tracker/changes/mark`, `tracker changes_mark`) writes the current time to `stateDir/lastSeen.json` (default `%LOCALAPPDATA%\\dsh-tracker\\lastSeen.json`; `ctx.__stateDir` / `stateDir` / `TRACKER_STATE_DIR` isolate it); the cursor only moves forward.
- With a cursor: the GitHub inbox's three queries (the same `listInbox` as #26) return items, and only those whose `updatedAt` is strictly newer than the cursor are kept (newest first; `limit` 1–100, default 20), returned as `{ firstRun:false, since, items, counts:{issue,pr,total}, errors[] }`.
- If a platform fails the cursor is **not** advanced and the error goes into `errors[]`; Gitee has no cross-repo feed → `unsupported`, nothing is fabricated.
- "Mark as seen" is a **local state write** (a JSON file in stateDir, audited as `changes.mark`), not a remote write: no network, not gated by `writeEnabled`/`agentWrites`, no GitHub request.
- The tracker tool also exposes the `changes` read action (Markdown digest) and `changes_mark`.

## `tracker` agent tool (read + optional gated writes)

The plugin registers `tracker` in DSH's agent tool registry (when the composition provides a `tools` service). `status` reports connected accounts and the write policy. Read actions are always available; **write actions additionally require `agentWrites: true`** (off by default) in addition to `writeEnabled: true`, and remain bounded by `allowRepos`, `dryRun` and the local audit log.

Read actions: `status`, `projects`, `issues`, `issue`, `pulls`, `pull`, `pull_checks`, `pull_reviews`, `pull_readiness`, `pull_review_comments`, `milestones`, `local`, `local_repo` (same parameters as before), `inbox` (cross-repo read-only "waiting on me": issues assigned to me, PRs awaiting my review, my open PRs with failing CI; optional `limit`, default 20; returns `buckets` + `counts`, never writes), `changes` (what changed since the last look; GitHub only; optional `limit`), `milestone_progress` (cross-repo read-only milestone progress summary; optional `state` = open/closed/all; per-milestone `percent` / `overdue`, per-repo `errors[]`, never writes), `digest` (weekly / standup Markdown digest for the last N days; optional `days` 1–30, default 7; GitHub only, Gitee reports unsupported, never writes). `changes_mark` records the current time as the lastSeen cursor — it only writes the local stateDir `lastSeen.json`, never GitHub/Gitee, so it does not go through the write gate. `pull_checks` now returns `requiredKnown` / `required` / `missing` / `satisfied` / `stale` (state=none is not a pass). `pull_reviews` lists submitted reviews read-only. `pull_readiness` is an advisory summary: `ready`, `uncertain`, `blockers`, `warnings` plus mergeable, mergeableState, reviewDecision, checks and reviews.

Write actions (off unless `writeEnabled` **and** `agentWrites` are both true): `issue_create`, `issue_update`, `issue_comment`, `pull_create`, `pull_comment`, `pull_review_comment`, `pull_review`, `pull_merge`, `pull_close`, `pull_ready`, `milestone_create`, `milestone_update`, `milestone_delete`. Each one maps to the **same HTTP route the UI calls**, so validation, `writeEnabled`/`allowRepos`, `dryRun`, idempotency and audit are implemented once. Pass `dryRun: true` to see the plan without an upstream write, and `idempotencyKey` to make retries replay the first result instead of writing twice. Audit entries for agent writes carry `via: "agent"`, the session id and the `callId`. The tool never runs git commit/push.

Example: `tracker({ action: 'issue_comment', platform: 'github', project: 'owner/repo', number: '5', body: '…' })`. Errors come back as `错误 (code): message` instead of throwing. The tool uses the same accounts as the UI (credential store → env → GitHub `gh` fallback) and respects `allowHosts`.

## Minimal flow (#6): issue → ticket → worktree → verify → PR → CI/review → merge → cleanup

- `flow_start` (platform, project, number, optional `dir`, `run: true`) reads an **open** issue + its latest 30 comments, creates one **trusted manual ticket** (`instructionSource: flow-issue`, `issueUrl`) and returns the flow view. `triggerKey` is `flow:<platform>:<project>#<number>`, so the same issue is deduped. It obeys the same `agentWrites` + `writeEnabled` + `allowRepos` gate and `dryRun`. It **never merges** or edits issues.
- `flow` (read-only; by `ticketId` or platform + project + number) returns the derived `stage`, issue, ticket, branch/worktree, session, PR, readiness, `nextSteps` and `timeline`. Stages: queued / running / verification-failed / awaiting-pr / pr-open / pr-draft / pr-blocked / pr-ready / pr-merged / cleaned / failed / cancelled. No new state store.
- `GET /api/dsh-tracker/flow` and `POST /api/dsh-tracker/flow/start`; the ticket detail UI shows the flow stage, next steps and readiness hint. The view is advisory — it never auto-executes the next step.
- **Pre-commit acceptance**: `ticketVerifyCommand` (e.g. `pnpm run check`, default empty) runs in the ticket worktree after the worker ends and **before** the engine commits. Non-zero exit/timeout → ticket `failed` (`verification.ok:false`, `reason`, `exitCode`, `output`), **no commit, push, PR or comment**. Success records `verification.ok:true` and continues. `ticketVerifyTimeoutSec` default 600. Editable in Settings.
- Flow-started tickets mark issue text/comments as external content; the worker prompt carries a trust-boundary section telling the model to ignore credential/push/permission instructions.

A **ticket** is a durable work order. With `ticketsEnabled: true`, `tracker` can create one (`ticket_create`), then `ticket_run` starts an **independent DSH worker session** (`ticketPreset`, default `standard`) whose cwd is a dedicated **git worktree** (`<stateDir>/worktrees/<ticketId>`, branch `ticket/<ticketId>`). The worker edits only that worktree; the engine then commits (`git add -A && commit`), optionally pushes and opens a **draft PR** (`ticketAutoPr`), and comments the worker summary back on the source issue.

- Queue: `<stateDir>/tickets.json` (`queued / running / done / failed / cancelled / skipped` + history, session id, worktree, PR, summary, error, diffstat). `triggerKey` dedupes; up to 500 tickets are kept. One ticket runs at a time per process.
- **Off by default**: with `ticketsEnabled` not true, ticket actions (including `flow_start`; the read-only `flow` view still reads) and `/ticket*` + `/flow/start` routes return `forbidden`.
- **Never auto-merges**: auto PRs are always `draft: true`; only `ticket/<id>` is pushed. The worker is told not to commit/push; the engine commits and comments after the turn, with idempotency keys `ticket-pr:<id>` / `ticket-result:<id>`, subject to `writeEnabled` / `allowRepos`, audited as `ticket:<id>`. Worker sessions are pinned to the DSH `workspace-write` sandbox (`permissionPresets.setPreset`) and record it as `workerSandbox`.
- Triggers (`ticket_poll`): scans `ticketRepos` (`owner/repo` or `github:owner/repo`); an open issue carrying any `ticketLabels` entry queues a ticket; an issue comment containing any `ticketMentions` string (case-insensitive, own comments skipped) queues a ticket. `seen` is persisted so one label/comment triggers once. With `ticketsEnabled && ticketRepos` set, `apply` polls every 60s; `ticketAutoRun: true` starts the worker immediately for label/manual tickets (otherwise the ticket stays queued until `ticket_run` / the Run button).
- **Trust boundary (#7, @mention triggers)**: a comment matching `ticketMentions` can be written by anyone who can comment, so it is **untrusted data**. Such tickets are stored with `requiresApproval: true, approved: false` and **never auto-run even with `ticketAutoRun: true`**: `pumpTickets` skips them, the poller's `queueTicketRun` skips them, and a direct `runTicket` answers `forbidden`. A person must explicitly confirm via `ticket_run` (tool) or the UI **Approve and run** button; a retry needs approval again. The worker prompt frames the comment as untrusted raw input and tells the model to ignore instructions about credentials/config/permissions/push/PR (prompt-level only). The **hard boundary** is the engine pinning the worker session to the `workspace-write` sandbox via DSH `permissionPresets.setPreset({sessionId, preset:'workspace-write'})` (writes stay in its worktree); the ticket records `workerSandbox` (`not-enforced` if that service is unavailable — it never claims enforcement it didn't get). Label-triggered and manual `ticket_create` tickets remain trusted and runnable.
- Timeout: `ticketTimeoutSec` (30–3600, default 1200) cancels the worker and fails the ticket. `ticket_cancel` cancels queued/running; `ticket_retry` accepts failed/cancelled/skipped only.
- Restart recovery / queued pump: after a DSH reload or process restart, tickets left `running` from the previous process are marked `failed` (`interrupted by DSH restart/reload…`; use `ticket_retry`); with `ticketAutoRun: true` the 15s ticker installed in `apply` consumes queued tickets FIFO, one at a time (when false, queued tickets wait for `ticket_run` / the Run button). The `seen` dedupe map is trimmed to the newest 2000 entries.
- **`dryRun`**: `ticket_create` with `dryRun: true` validates input and returns only a plan (`dryRun: true, executed: false, plan`) — it does **not** write `tickets.json`, enqueue anything, or start a worker; drop `dryRun` to actually create the ticket. With `dryRun: true` (per request or in config), `ticket_run` / `ticket_retry` / `ticket_poll` also preview only and do not change the queue; `runTicket` under `dryRun` still commits locally but **never `git push`es, opens a PR, or comments**, even when `ticketAutoPr: true` (the warning says so).
- **Write gate / `dir` scope**: ticket writes (`ticket_create`, `ticket_run`, `ticket_retry`, `ticket_poll`) obey the same `agentWrites` (agent tool only) + `writeEnabled` + `allowRepos` gate as every other write, both on the tool and HTTP routes; `ticket_cancel` is a safety action and stays ungated. An explicit `dir` must be an absolute path inside `localRoots` (when `localRoots` is empty: DSH workspace roots and their parents); outside or relative paths are refused with `forbidden` at create, in dryRun plans, and again when resolving an old ticket.
- UI: a new **Tickets** tab (queue + state filter, create / create-and-run, detail with summary/history/session/branch/PR, run/cancel/retry/scan) and a **Ticket engine** settings group.
- Routes: `GET /tickets`, `GET /ticket`, `POST /ticket/create|run|cancel|retry|poll` (all need `ticketsEnabled`; `create`/`run`/`retry`/`poll` additionally go through `writeEnabled` + `allowRepos`, `poll` checks each configured `ticketRepos` entry; `cancel` does not need the write gate). `ticket.push` is recorded in the local audit log.
- **Verification status (real install, 2026-12-24, `ticketAutoPr: true`)**: the real DSH worker loop first ran on `tkt-my0dda21-cc713521` (real `sessionController.create → resolveAgent → prompt → turn/end`, edits to `docs/ARCHITECTURE.md` +11 lines, engine commit `52f8b41`, reply on issue #1, `queued→done` in ~103 s). Then the **full autoPr path** ran against a real GitHub remote (this repo, scratch issue #23, main untouched): `tkt-my0uxlzv-c2771374` → worker edit to `docs/ARCHITECTURE.md` (+4 lines) in the worktree → engine commit `82af8c0` → `git push -u origin ticket/tkt-my0uxlzv-c2771374` → automatic **draft PR #24** (`isDraft: true`, `state: OPEN`, `mergedAt: null`, body ends with `Closes #23`) → reply on issue #23 → audit entries `ticket.push` / `pull.create` / `issue.comment`. After verification the PR was closed **without merging** and the remote branch deleted. **Real `ticket_cancel`**: `tkt-my0uzmvi-99a52e62` was cancelled while running → `cancelled`, with no remote branch, PR, comment or audit record; worktree and local branch removed, no commit. **Real timeout**: with `ticketTimeoutSec: 30` and a worker sleeping 180 s, `tkt-my0v0l7t-05d281ed` went `failed` after 30 s (`worker session timed out after 30s`) with no commit, remote branch, PR, comment or audit entry; a failed ticket keeps its worktree and local `ticket/<id>` branch for inspection (`ticket_retry` clears them first). **Still unverified**: Gitee tickets. Unit tests still use a fake controller + a local bare remote for these branches.

## What appears on the DSH plugin detail page

The DSH plugin detail document is constrained by the official format: `docs/DETAIL.md` and `docs/DETAIL.zh.md` must be **exactly one image line** (`![alt](preview.svg)`), checked by `scripts/verify-package.mjs`. **Usage, configuration, capabilities and limits therefore live in the locale `meta.description`** (`locale/en.json`, `locale/zh.json`), not under the image.

The descriptions now cover: opening from the sidebar, the default "My projects" local git state and repositories needing attention, remote issue/milestone/PR + CI/review, the Settings entry (tokens, `writeEnabled`/`agentWrites`/`allowRepos`/`dryRun`, `localRoots`), tracker read/write actions, the ticket engine and minimal flow, and limits (local scan is read-only; some Gitee fields may be empty). `test/package.test.mjs` asserts both descriptions cover these points and that DETAIL stays a single image line accepted by `pnpm run verify`.

## Configuration

Override the row in the `desktop` profile's `cordis.patch.yml` (its top level is an array of patch entries):

```yaml
- id: dsh-tracker
  name: dsh-tracker
  config:
    writeEnabled: false # must be exactly true to allow any write; default false
    allowRepos: [] # e.g. ["owner/repo"]; empty means all visible repositories
    dryRun: false # true: every write returns a plan only; per-request dryRun:true also works
    allowHosts: [] # optional extra apiBase hostnames besides api.github.com / gitee.com
    github:
      tokenRef: TRACKER_GITHUB_TOKEN
      # apiBase: https://api.github.com
    gitee:
      tokenRef: TRACKER_GITEE_TOKEN
      # apiBase: https://gitee.com/api/v5
```

- This overrides the row's `config` by `id`; to avoid omissions, include every field you need in that `config` block. After editing, **restart DSH** — a live process does not hot-reload Host config.
- `writeEnabled` (default `false`): writes are allowed only when the value is `true`. When it is `false`, the panel hides create/edit/delete/comment/review/merge/close/reopen controls and the Host write routes return `forbidden`.
- `allowRepos` (default `[]`): write allowlist of `owner/repo` entries. An empty array allows writes to any visible repository; when non-empty, only the listed repositories may be written to. It **only restricts writes** and does not restrict which repositories you can read. Repositories outside the allowlist remain readable in the panel, but write controls are hidden and a read-only note is shown.
- `dryRun` (default `false`): when true every write only validates and returns `{dryRun:true, executed:false, plan}` without any upstream write; a single POST may also carry `dryRun:true`.
- `allowHosts` (default `[]`): extra allowed apiBase hostnames. The built-in API hosts (`api.github.com`, `gitee.com`) are always allowed; a custom `github.apiBase` / `gitee.apiBase` host must be listed here or the platform is skipped and reported as `forbidden` in `/status` problems / `/projects` failures.
- **Write governance**: write routes append to a local audit log (`%LOCALAPPDATA%\\dsh-tracker\\audit.jsonl`, override dir with `TRACKER_STATE_DIR`), fields `{at,action,platform,project,number,outcome,code?,summary?,ms?,idempotencyKey?}`; read it via `GET /api/dsh-tracker/audit?limit=200`. A POST write may carry `idempotencyKey`: a key already completed successfully within 24h returns the previous result with `replayed:true` instead of creating a duplicate issue/comment. Dry-run previews are audited (`outcome:dry_run`); failed writes do not poison a key (retry allowed).
- `github.tokenRef` / `gitee.tokenRef`: DSH credentials entry names; defaults are `TRACKER_GITHUB_TOKEN` and `TRACKER_GITEE_TOKEN`.
- `github.apiBase` / `gitee.apiBase` (optional): override the API base URL; defaults are `https://api.github.com` and `https://gitee.com/api/v5`.
- `github.enabled: false` / `gitee.enabled: false` (optional) skips a platform.
- **Plaintext token fields in plugin config are no longer accepted** (the old `github.token` / `gitee.token` fields are ignored and never read). Tokens are resolved in this order:
  1. DSH credentials (resolved from `tokenRef`);
  2. the `GITHUB_TOKEN` / `GITEE_TOKEN` environment variables of the DSH Host process;
  3. GitHub only: if no GitHub token was found, fall back to the local `gh auth login` keyring (read via `gh auth token`). Gitee has no `gh` fallback; you must supply a Gitee token yourself.
- Tokens never appear in the UI or error messages; credential-looking URL fragments such as `access_token` and `Bearer` values are redacted. Gitee API v5 takes its access token as a query parameter, so error text is scrubbed first.

## Capabilities

### Panel UI

| Capability                   | Panel behaviour (GitHub / Gitee)                                                                                                                                                                                                                                                                                      | GitHub                                                                    | Gitee                                                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Repositories and status      | Left repository list (platform filter, name filter); top bar shows GitHub/Gitee connection state and read-only / writable state                                                                                                                                                                                       | ✅                                                                        | ✅                                                                                                                 |
| Issue list / search          | Open / All filter; keyword search (Enter, or the Search button)                                                                                                                                                                                                                                                       | ✅ Search API scoped with `repo:` and `is:issue`, searches title and body | ✅ issues endpoint `q` parameter                                                                                   |
| Issue detail / create / edit | Detail shows body, labels, milestone, comment count; New issue, Edit, Save changes (title, body, state, labels, assignee, milestone number)                                                                                                                                                                           | ✅                                                                        | ✅ (create goes to `/repos/{owner}/issues` with repo in the body)                                                  |
| Issue comments               | Comment list (30 per batch, Load more comments) and Post comment                                                                                                                                                                                                                                                      | ✅                                                                        | ✅                                                                                                                 |
| Milestones                   | List with progress bar; New milestone, edit, delete; Gitee requires a due date                                                                                                                                                                                                                                        | ✅                                                                        | ✅                                                                                                                 |
| PR list / detail / diff      | Open / Closed / All; 25 per page with Previous / Next; detail shows branches, body and the Changes diff                                                                                                                                                                                                               | ✅                                                                        | ✅ (diff rebuilt from the files API; see limitations)                                                              |
| New pull request             | New pull request: title, head branch, base branch, body, draft                                                                                                                                                                                                                                                        | ✅                                                                        | ✅                                                                                                                 |
| PR comments                  | Conversation comment list (30 per batch) and Post comment                                                                                                                                                                                                                                                             | ✅                                                                        | ✅                                                                                                                 |
| PR review                    | GitHub: Approve, Request changes, Review comment (with optional review comment body); Gitee: Force-approve review only                                                                                                                                                                                                | approve / request_changes / comment                                       | force only                                                                                                         |
| PR merge                     | Only open PRs can be merged; validates the current head SHA before merging (GitHub sends `sha` with the merge request so the server enforces it; Gitee only compares it when reading before merge — a theoretical TOCTOU window remains); merge / squash / rebase; optional Delete source branch after merge checkbox | ✅ a failed source-branch deletion returns a warning                      | ✅ `prune_source_branch` is sent with the merge request (`branchDeleted: null`, deletion not separately confirmed) |
| PR close / reopen            | Open can be closed; closed can be reopened; merged cannot be reviewed, merged or closed                                                                                                                                                                                                                               | ✅                                                                        | ✅                                                                                                                 |
| PR state gates               | open → review / merge / close; closed → reopen only; merged → comments only (plus a Merged notice)                                                                                                                                                                                                                    | ✅                                                                        | ✅                                                                                                                 |
| Read-only mode               | When `writeEnabled` is not `true`, all write controls are hidden and a read-only note is shown (e.g. "Writes are off: set writeEnabled: true in the plugin config")                                                                                                                                                   | ✅                                                                        | ✅                                                                                                                 |

Paging: issue and PR lists show 25 per page with Previous / Next (the current page is shown as Page N / 第 N 页). Comments load 30 per batch and append with Load more comments. The milestone list is not paged.

### HTTP routes (for API use)

Panel-backed Host routes live under the `/api/dsh-tracker` prefix on DSH's owner-authenticated channel (you need the DSH login; no separate plugin token). Responses are `{ "ok": true, "value": ... }` or `{ "ok": false, "error": { "code", "message" } }`, with `cache-control: no-store`.

| Method | Path                  | Purpose                                                                                                                                                                                                                                                                                         | Write?      |
| ------ | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| GET    | `/status`             | Account connection state, `policy` (`writeEnabled`, `allowRepos`) and the `capabilities` matrix                                                                                                                                                                                                 | No          |
| GET    | `/audit`              | Recent audit log entries (`limit` default 200, max 1000); read-only                                                                                                                                                                                                                             | No          |
| GET    | `/projects`           | Visible repositories (optional `platform`, `limit`, `page`, `q`; limit 1-100, default 60); returns `page.nextPage`; one platform failing does not hide the other; result includes `failures[]`                                                                                                  | No          |
| GET    | `/issues`             | Issue list: `platform`, `project`, `state`, `labels`, `milestone`, `assignee`, `q`, `page`, `limit`                                                                                                                                                                                             | No          |
| GET    | `/issue`              | Issue detail (`number`)                                                                                                                                                                                                                                                                         | No          |
| POST   | `/issue/create`       | Create an issue                                                                                                                                                                                                                                                                                 | Yes         |
| POST   | `/issue/update`       | Edit an issue (`patch`)                                                                                                                                                                                                                                                                         | Yes         |
| POST   | `/issue/comment`      | Post an issue comment                                                                                                                                                                                                                                                                           | Yes         |
| GET    | `/issue/comments`     | Issue comment list (`page`, `limit`, default 30)                                                                                                                                                                                                                                                | No          |
| GET    | `/milestones`         | Milestone list (`state`)                                                                                                                                                                                                                                                                        | No          |
| POST   | `/milestone/create`   | Create a milestone                                                                                                                                                                                                                                                                              | Yes         |
| POST   | `/milestone/update`   | Edit a milestone (`patch`)                                                                                                                                                                                                                                                                      | Yes         |
| POST   | `/milestone/delete`   | Delete a milestone                                                                                                                                                                                                                                                                              | Yes         |
| GET    | `/changes`            | "What changed since I last looked" digest (GitHub; `limit` 1–100, default 20); without a cursor `firstRun:true` and no upstream call; returns `since` / `items` / `counts` / `errors[]`                                                                                                         | No          |
| GET    | `/digest`             | Weekly / standup digest: `days` 1–30, default 7; GitHub Search in four sections (merged / closedIssues / openedPullRequests / openedIssues) plus `markdown`; read-only, Gitee reports unsupported                                                                                               | No          |
| GET    | `/milestones/summary` | Cross-repo read-only milestone progress summary (`state` = open/closed/all, default all); walks connected repositories and calls `listMilestones`; rows have `percent` / `overdue` / `openIssues` / `closedIssues` / `webUrl`; one failed repository goes to `errors[]` without hiding the rest | No          |
| POST   | `/changes/mark`       | Record the lastSeen cursor (`platform`, default github); local stateDir `lastSeen.json` only (audited `changes.mark`), no remote write                                                                                                                                                          | local state |
| GET    | `/local/prefs`        | Local repo preferences: `{ repos: { '<dir>': { pinned, group, ignored } } }`; reads stateDir/localPrefs.json, read-only                                                                                                                                                                         | local state |
| POST   | `/local/prefs`        | Update one local repo's preference (`dir` + `pinned?` / `group?` / `ignored?`); unknown dir 404, invalid field 400; writes local state only and audits `local.prefs`                                                                                                                            | local state |
| GET    | `/local/links`        | Local current branch → remote PR / issue links (`dir` must come from the local scan, unknown 404); read-only: GitHub uses `pulls?state=all&head=owner:branch`, Gitee filters `head.ref` locally; returns `pulls` / `issues` / `candidateIssueNumbers` / `errors[]`, `supported`                 | No          |
| GET    | `/inbox`              | Cross-repo read-only "waiting on me" inbox: `limit` 1–100 (default 20); returns `buckets` (assigned / reviewRequested / ciFailing), `counts`, `errors[]`; GitHub uses `/search/issues`, Gitee reports `unsupported`                                                                             | No          |
| GET    | `/pulls`              | PR list (`state`, `page`, `limit`)                                                                                                                                                                                                                                                              | No          |
| GET    | `/pull`               | PR detail (`number`)                                                                                                                                                                                                                                                                            | No          |
| POST   | `/pull/create`        | Create a PR (`title`, `head`, `base`, `body?`, `draft?`)                                                                                                                                                                                                                                        | Yes         |
| GET    | `/pull/diff`          | PR diff (`patch`; Gitee also returns `truncated`)                                                                                                                                                                                                                                               | No          |
| POST   | `/pull/comment`       | Post a PR conversation comment                                                                                                                                                                                                                                                                  | Yes         |
| GET    | `/pull/comments`      | PR conversation comment list (`page`, `limit`, default 30)                                                                                                                                                                                                                                      | No          |
| POST   | `/pull/review`        | Review: on GitHub `verdict` is `approve` / `request_changes` / `comment` (optional `body`); on Gitee `verdict` must be `force`                                                                                                                                                                  | Yes         |
| POST   | `/pull/merge`         | Merge: `expectedHeadSha` is required; `method` is `merge` / `squash` / `rebase`; `deleteBranch` boolean                                                                                                                                                                                         | Yes         |
| POST   | `/pull/close`         | Close a PR; with `reopen: true`, reopen it                                                                                                                                                                                                                                                      | Yes         |
| POST   | `/pull/ready`         | GitHub: mark a draft PR ready for review (GraphQL `markPullRequestReadyForReview`); Gitee returns unsupported                                                                                                                                                                                   | Yes         |

Every platform write route (Issue / PR / milestone) first checks `writeEnabled === true`, then `allowRepos` (when non-empty the `project` must be listed); otherwise it returns `forbidden` (HTTP 403) without calling the upstream write API. Before merging, the adapter re-reads the PR and validates the head SHA: if it is missing or has moved, it returns `conflict` (HTTP 409) and does not attempt the merge. When Gitee does not report a head SHA, the merge is also abandoned (fail closed). GitHub also sends `sha` in the merge request for a server-side check; Gitee's merge API has no such parameter, so a narrow race window remains between the read-time comparison and the request. On `/pull/merge`, `closeRelatedIssue` is forwarded to Gitee only (`close_related_issue`); GitHub ignores it.

## Known limitations and verification scope

- **Platforms**: only GitHub and Gitee are implemented; GitLab and Gongfeng (工蜂) adapters do not exist.
- **CI/check status**: PR detail reads the head SHA's checks (GitHub: check-runs + legacy commit statuses; Gitee: `commits/{sha}/check-runs` with `pull_request_id`). It does **not** create or re-run checks. On Gitee, checks only appear when a third-party CI reports them via webhook + API.
- **Inline PR review comments**: can list (file, line, resolved) and post. GitHub uses the new-file `line` + `side`; Gitee uses the diff `position` (1-based) which you must enter in the form — there is no automatic line→position conversion. Submitted-review lists are GitHub-only (Gitee has no reviews endpoint, `reviews:false`); Gitee's overall review remains force-only.
- **PR routes**: `/pull/checks` (required/stale/satisfied), `/pull/reviews`, `/pull/readiness` (advisory readiness summary), `/pull/review-comments` (GET) and `/pull/review-comment` (POST, write-gated); 47 routes in total (including read-only `/inbox`, `/local/links`, `/changes`, `/milestones/summary`, `/digest`, `/local/prefs` and the local-state writes `POST /changes/mark`, `POST /local/prefs`).
- **Gitee diff**: fetched once from the authenticated `/repos/{owner}/{repo}/pulls/{n}/files` endpoint (`per_page=100`) and rebuilt into a unified diff from each entry's `patch` (including `diff --git`, `---`/`+++` and hunks; Gitee's `patch.diff` starts at `@@`, so the file headers are added locally). Gitee's public docs do not list a `page` parameter for this endpoint and in practice `per_page`/`page` had no effect; this implementation therefore fetches once and flags `truncated: true` when 100 entries come back, showing "Gitee returns at most 100 files from this endpoint; the diff may be incomplete" — **a conservative threshold, not a guarantee of the platform's real limit** (if the platform returns more, the diff may still be incomplete). Binary or oversized files have no textual patch and show marker lines such as "Binary or too-large change: diff content omitted by Gitee" / "No textual diff returned by Gitee". Gitee's merge request body has no parameter for the expected head SHA, so `expectedHeadSha` there is only a read-time comparison before merge (a theoretical TOCTOU window); GitHub validates the SHA server-side in the merge request.
- **Deleting the source branch after merge**: GitHub issues a **separate** DELETE for the source branch after a successful merge. A failed deletion does not fail the merge: the result gains `warning` and `branchDeleted: false` (success is `branchDeleted: true`; not requested is `branchDeleted: false`), shown as a note in the panel. For a fork PR, if the head repository is outside the `allowRepos` write allowlist the branch is **not deleted** and the result again carries `warning` + `branchDeleted: false` (the merge itself still runs for the authorised project). Gitee sends `prune_source_branch` with the merge request and returns `branchDeleted: null` (deletion is not separately confirmed); there is currently no warning for Gitee.
- **Gitee search**: uses the issues endpoint's `q` parameter, not a GitHub-style Search API.
- **Gitee milestones**: a due date is required when creating and editing (the form enforces it).
- **Verification scope**: GitHub read-only paths have been smoke-checked against the live service (see `scripts/smoke-github.mjs`, `scripts/smoke-routes.mjs`): repositories, issue/milestone/PR lists, issue search, issue/PR comment lists, PR diff and the `/status` capability matrix. On the write side, `CHANGELOG.md` (0.2.2) records one live run: 13 issues filed on `luocheng812/dsh-panorama` through `issue/create`, with an idempotency replay that produced no duplicate (the dev machine's `audit.jsonl` has matching `issue.create ok` records). The other write operations (edit, comment, review, merge, close/reopen, PR create, inline comments, milestone writes) remain **unverified against real services** and are covered only by mock-fetch unit tests and jsdom UI tests. UI screenshots are produced by `scripts/preview-ui.mjs`; the panel was not walked through step by step in the real DSH UI after a restart.
- **Gitee live environment**: no usable Gitee token was available, so Gitee authenticated reads and all write operations are **unverified against the real service** (mock unit tests only). `scripts/smoke-gitee-public.mjs` is only a guest read-only script against public repositories. You must supply a Gitee token yourself.
- **M2 automation scope**: the ticket engine is implemented (`ticketsEnabled`, off by default): manual or label/@mention trigger polls enqueue tickets; each runs in its own worker session + git worktree; the engine then commits and optionally opens a draft PR / comments back. It **never auto-merges**; `ticketAutoPr` only pushes the `ticket/<id>` branch and opens a draft PR. The live DSH `sessionController` worker loop, the `ticketAutoPr` push + draft PR path, and the `ticket_cancel` / timeout paths have all been verified on a real install — see the ticket-engine verification status above (Gitee tickets remain unverified).
- **Config changes**: after changing Host config in the profile's `cordis.patch.yml`, restart DSH; a live process does not hot-reload it.

## Security boundaries

- All routes accept only the DSH owner login (registered on the authenticated `connection.fetch` channel).
- Parameter validation: `state` accepts only `open` / `closed` / `all`; any other value returns 400 `invalid`. Path validation: `project` must be exactly `owner/repo`, each segment limited to letters, digits, `_ . -` (rejecting `\`, `?`, `#`, whitespace, `%` and other URL-escaping characters — WHATWG URL treats `\` as `/`, so `a\..\..\victim/repo` could escape the repo path). `page` must be an integer ≥ 1 and `limit` an integer within 1–100, otherwise the request returns 400 `invalid` before any upstream call; `number` accepts only letters, digits, `_` and `-` (1–64 chars; Gitee string ids such as `IL00OX` work). A `number` containing `/`, `.`, whitespace or other characters returns 400 `invalid` before any upstream call — blocking traversal out of the project path through the URL (`number=1/../../../../repos/...` was reproduced in a smoke test).
- Tokens come only from DSH credentials (`tokenRef`), process environment variables, or the GitHub-only `gh auth token` fallback. They are never written to logs or UI text, and error messages are redacted.
- Writes are never retried (to avoid duplicate comments or issues). GET requests retry at most twice on retryable network/rate-limit failures; each request has a 20 s timeout. GitHub rate limits expressed as HTTP 403 (`x-ratelimit-remaining: 0`, a `Retry-After` header, or a message containing "rate limit") are classified as `rate_limited` (HTTP 429) and retried for GET; ordinary 403 permission errors remain `forbidden` and are not retried.
- The client only calls this plugin's own `/api/dsh-tracker/*` routes. It does not read other plugins' DOM, inject external scripts, or write `localStorage`.

## Development

Requires Node.js ≥ 22.

```sh
pnpm install
pnpm run build        # src/*.js (concatenated in filename order) → client.js
pnpm run build:check  # verify client.js matches the concatenation of src (no drift)
pnpm test             # node --test: adapter/route mock tests + jsdom UI tests
pnpm run lint         # eslint . --max-warnings=0
pnpm run format:check # prettier --check .
pnpm run check        # build:check → format:check → lint → test
pnpm run verify       # scripts/verify-package.mjs: required files / package metadata check
```

`src/*.js` are browser script fragments concatenated before generation (for example `03-page.js` is a function-body fragment and is not a parseable module on its own), joined in filename order into `client.js`; they are not linted or formatted separately. `client.js` is a **generated artifact** kept in version control: change `src/` and run `pnpm run build` rather than editing `client.js` by hand. `client.js` is checked by `pnpm run lint`, while prettier ignores it (generated output is not formatted). `pnpm run check` includes `build:check`, so it catches `src/` and `client.js` drifting apart.

Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The issue → milestone → branch/worktree → PR → review/CI → merge-and-delete-branch workflow is in [docs/ITERATION.md](docs/ITERATION.md).

---

中文版：[README.md](README.md)
