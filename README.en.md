# Project tracker (dsh-tracker)

> Source: https://github.com/luocheng812/dsh-tracker · Issues: https://github.com/luocheng812/dsh-tracker/issues

One DeepSeek Harness (DSH) panel for local git state and the issues, milestones and pull/merge requests of GitHub, Gitee and Tencent Gongfeng (git.woa.com). The default view is the local repositories; remote actions are opt-in, and writes are off by default.

Current version: **0.1.3**. Sources are TypeScript under `src/`; generated bundles live in `dist/` and are not committed. Documentation map:

- Usage and configuration: [README.md](./README.md) (Chinese main document) · Chinese entry: [README.zh.md](./README.zh.md) · English: this file
- HTTP API reference and full configuration tables: [docs/API.md](./docs/API.md)
- Code structure, platform contract and local state: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- Team workflow and release process: [docs/ITERATION.md](./docs/ITERATION.md)
- Verification scope and unverified items (single source for test counts): [docs/VERIFICATION.md](./docs/VERIFICATION.md)
- Repository documentation standard: [docs/DOCS_STANDARD.md](./docs/DOCS_STANDARD.md)
- Changelog: [CHANGELOG.md](./CHANGELOG.md)

## Feature overview

| Tab | What it shows | Network |
| --- | --- | --- |
| My projects | Local git repositories: branch, uncommitted changes, unpushed commits, ahead/behind, recent commits, branches and remote; configurable attention rules | No — local git only |
| Remote issues / PRs | Repositories, issues, PRs/MRs, diffs, CI checks, reviews and readiness of connected platforms; platform bar groups GitHub / Gitee / Gongfeng, account state is a compact chip, and top-level tabs are grouped into Workspace / Collaboration / Insights | Yes |
| Tickets | Durable ticket queue; create, run, cancel, retry and scan triggers; worker summary and history; worker session archived on settle; one-shot archive of leftover historical sessions | Yes (worker / result comment) |
| Waiting on me | Cross-repo read-only inbox and What changed since I last looked | Yes |
| Reports | **Read-only statistics**: cross-repo milestone progress summary; weekly / standup Markdown digest; no remote writes and no retrospective records | Yes |
| Milestones | Milestone create / edit / delete and per-repo progress; a top-level tab and the single management entry | Yes |

Settings live under **DSH Settings → Project tracker**, also reachable from **Plugins → Project tracker → Configure dsh-tracker**.

## Install

This is a DSH bundle: `package.json` declares `dsh.bundle.patch` and `dsh.client`; `cordis.patch.yml` inserts the host plugin row; `index.js` exports `dist/host/index.js`; `dist/client/index.js` is loaded by the DSH client module loader.

1. Keep the repository at a stable path. The desktop profile records it as a `link:` dependency; moving or deleting the directory uninstalls it.
2. In DSH Plugin Manager add this directory as a local bundle, or call `plugin_manager install_bundle` with the absolute repository path for the `desktop` profile.
3. Restart DSH after the first install. Later settings saves hot-reload the plugin.
4. Open **Project tracker** from the sidebar and configure tokens/policy in **DSH Settings → Project tracker**.

The bundled `cordis.patch.yml` only adds the plugin row and has no `config`. Put your configuration in the profile's `cordis.patch.yml` as an override row with the same `id`.

## Using the panel

### My projects (default tab)

- Stat cards: local repos, needs you, uncommitted, unpushed, no upstream.
- The list defaults to **Needs attention**; All / Uncommitted / Unpushed filters; search by name, path or remote.
- Default attention rules are uncommitted changes and unpushed commits. **Behind upstream**, **No upstream** and **stale N days** are opt-in in Settings.
- Detail: uncommitted changes with per-file add/remove counts, unpushed commits, recent commits, branches and remote. Copy path and open in file manager are available.
- Pin / group / ignore preferences are stored in local `stateDir/localPrefs.json`. **Find links** loads PRs/issues for the current branch only when clicked.
- Scanning: when `localRoots` is empty, DSH workspaces and their parent directories are used; otherwise the listed absolute roots and their immediate subdirectories. Local scanning is read-only git and never commits, pushes or switches branches.

### Remote issues / PRs

This tab shows only issues and pull requests; milestones (view / create / edit / delete) live in the top-level Milestones tab, and cross-repo progress in Reports.

- UI actions are driven by each adapter's `CAPABILITIES`, not by platform-name branches. The full-width platform bar groups All / GitHub / Gitee / Gongfeng with colour dots and repo counts; the repository list is grouped by platform.
- Issue and PR lists show 25 per page with open/closed/all filters; issues support search.
- Issues: detail, comments, create/edit. Milestones: list, progress, create/edit/delete (Gitee requires a due date).
- PRs: detail, diff, conversation comments, create, review, merge, close/reopen; GitHub can mark a draft ready.
- CI checks, submitted reviews, inline review comments and readiness are capability-dependent:

| Capability | GitHub | Gitee | Gongfeng |
| --- | --- | --- | --- |
| Issue / milestone read and write | yes | yes | yes (writes mock-tested only) |
| PR/MR list, detail, diff, comments, create, review, merge, close/reopen | yes | yes | yes (writes mock-tested only) |
| Review verdicts | approve / request_changes / comment | force | approve / request_changes / deny / comment |
| CI checks / merge readiness | yes | yes (checks only when reported) | yes (commit status) |
| Submitted review list | yes | — | yes |
| Inline review comments | yes | yes (`position` is a diff position) | — |
| Mark draft ready for review | yes | — | — |
| Cross-repo inbox / digest / changes | yes | — | — |
| Draft flag when creating a PR/MR | yes | yes | — (not sent on Gongfeng create) |

`—` means the platform does not offer it or the adapter does not support it; calls return `unsupported` instead of fabricating data.

### Waiting on me

- Read-only cross-repo inbox: open issues assigned to me, open PRs requesting my review, and my open PRs with failing CI. Queries are independent; failures are reported in `errors[]`.
- **What changed since I last looked** uses `stateDir/lastSeen.json` as a cursor. Without a baseline it returns `firstRun: true` and does not call upstream. **Mark as seen** writes only the local cursor and is not behind the write gate.
- Only GitHub currently provides the cross-repo inbox and change feed; Gitee and Gongfeng report `unsupported`.

### Reports

Read-only statistics, not a retrospective record; milestone create/edit/delete lives in the Milestones tab.

- Milestone progress summary: walks visible repositories of connected platforms and returns per-row `percent` (0 when `total=0`), `overdue`, `openIssues` and `closedIssues`; a failed repository goes into `errors[]`.
- Weekly / standup digest: last N days (1–30, default 7) of merged PRs, closed issues and newly opened PRs/issues as Markdown. GitHub is the only data source; the UI offers 7 / 14 / 30 days and Copy Markdown.

### Tickets

- Off by default (`ticketsEnabled: true` enables it); `ticketArchiveSession` is on by default and archives the worker session on settle. Leftover historical sessions can be archived once with the `tracker` action `ticket_sessions_archive` (or `POST /ticket/sessions/archive`, `dryRun` lists only). States: queued / running / done / failed / cancelled / skipped.
- Detail shows state, trigger, branch/worktree, worker session, PR, verification result, errors/warnings, summary and history.
- Actions: create, create-and-run, run, cancel, retry and scan triggers. Each run uses an independent DSH worker session and git worktree. Tickets never auto-merge or bump versions.
- Full behaviour and security boundaries are under **Ticket engine and flow** and in [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md).

### Milestones

- The top-level Milestones tab lists milestones and progress for the selected repository, with create/edit/delete (writes require the write policy; Gitee requires a due date on create).
- Open milestones are the default filter; switch to All when the only remote milestone is closed. Cross-repo progress lives in Reports.

## Settings

The settings page edits tokens, write policy, `localRoots`, attention rules, the ticket engine and per-platform connection settings. Saving policy uses DSH `configEditor.edit()` to write the profile and hot-reloads the plugin. Saving a token writes the DSH credential store and does not reload configuration. **Writes are off by default**.

### Tokens

- GitHub: `TRACKER_GITHUB_TOKEN`; env fallback `GITHUB_TOKEN`; with neither, the `gh auth token` fallback.
- Gitee: `TRACKER_GITEE_TOKEN`; env fallback `GITEE_TOKEN`.
- Gongfeng: `TRACKER_GONGFENG_TOKEN`; env fallback `GONGFENG_TOKEN`; sent as `PRIVATE-TOKEN`.
- The page shows configured / not configured, source and a mask, never the full token. Plaintext token fields in config are ignored.

### Main configuration keys

| Key | Default | Meaning |
| --- | --- | --- |
| `writeEnabled` | `false` | Allow writes (UI and host routes) |
| `agentWrites` | `false` | Allow `tracker` write actions (also needs `writeEnabled`) |
| `dryRun` | `false` | All writes return a plan without upstream writes |
| `allowRepos` | `[]` | Writable repository allowlist; **empty denies all writes** (safe default); `['*']` allows any repository (not recommended). Gongfeng supports nested `group/subgroup/repo` |
| `allowHosts` | `[]` | Extra allowed API hostnames (needed for non-built-in hosts) |
| `localRoots` | `[]` | Local scan roots (one absolute path per line) |
| `localAttentionBehind` / `localAttentionNoUpstream` / `localAttentionStaleDays` | `false` / `false` / `0` | Extra attention rules |
| `ticketsEnabled` | `false` | Enable the ticket engine |
| `ticketAutoRun` | `false` | Start newly queued label/manual tickets immediately; mention tickets still need explicit approval |
| `ticketAutoPr` | `false` | After the worker commits, push the ticket branch and open a PR/MR |
| `ticketWaitForChecks` | `false` | Poll CI checks after the auto PR opens; records status only, never merges |
| `ticketChecksTimeoutSec` / `ticketChecksIntervalSec` | `600` / `30` | CI poll timeout (60-3600s) and interval (10-300s) |
| `ticketArchiveSession` | `true` | Archive the worker session after a ticket settles (no permanent sessions) |
| `ticketCleanup` | `false` | After done, remove the worktree and local ticket branch (unpushed commits without a PR are kept) |
| `ticketVerifyCommand` / `ticketVerifyTimeoutSec` | empty / `600` | Pre-commit command run in the worktree and its timeout (10–3600 s) |
| `ticketLabels` / `ticketMentions` / `ticketRepos` | `[]` | Trigger labels, mention strings and scanned repos (`owner/repo` or `platform:owner/repo`; Gongfeng may be nested) |
| `ticketPreset` / `ticketTimeoutSec` | `standard` / `1200` | Worker session preset and timeout (30–3600 s) |
| `github` / `gitee` / `gongfeng` | enabled | Per-platform `enabled`, `tokenRef`, `apiBase` (`ghCommand` for GitHub) |
| `stateDir` | `$LOCALAPPDATA/dsh-tracker` or `~/.dsh-tracker` | Audit, idempotency, cursors, local prefs, ticket queue and worktrees; not editable in Settings, use `TRACKER_STATE_DIR` or YAML |

The full key table, every writable field and the YAML reference live in the Settings section of [docs/API.md](./docs/API.md); local state files and write governance are in [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md). Example in the profile's `cordis.patch.yml`:

```yaml
- id: dsh-tracker
  name: dsh-tracker
  config:
    writeEnabled: false
    agentWrites: false
    allowRepos: []
    allowHosts: []
    localRoots: []
    ticketsEnabled: false
    gongfeng:
      # tokenRef: TRACKER_GONGFENG_TOKEN
      # apiBase: https://git.woa.com/api/v3
```

## `tracker` tool

The plugin registers `tracker` with the DSH `tools` service and, when `skills` is available, a runtime skill with the same name. Read actions are always available; write actions need both `writeEnabled` and `agentWrites`; ticket writes also require `ticketsEnabled`.

### Read actions

`status` / `projects` / `issues` / `issue` / `pulls` / `pull` / `pull_checks` / `pull_reviews` / `pull_review_comments` / `pull_readiness` / `milestones` / `local` / `local_repo` / `inbox` / `changes` / `changes_mark` / `digest` / `milestone_progress` / `tickets` / `ticket` / `flow`.

### Write actions

`issue_create`, `issue_update`, `issue_comment`, `pull_create`, `pull_comment`, `pull_review_comment`, `pull_review`, `pull_merge`, `pull_close`, `pull_ready`, `milestone_create`, `milestone_update`, `milestone_delete`, `ticket_create`, `ticket_run`, `ticket_cancel`, `ticket_retry`, `ticket_poll`, `flow_start`.

- Validation, write gates, `dryRun`, idempotency and audit use the same functions as the HTTP routes; `dryRun: true` returns a plan, and a successful `idempotencyKey` retries replay the result (24 h).
- `pull_merge` requires `expectedHeadSha`; `ticket_cancel` is a safety action outside the write gate; `flow_start` needs an open issue and dedupes by `flow:<platform>:<project>#<number>`.
- Gongfeng only supports the `merge` method; Gitee reviews only support `force`; `pull_ready` is GitHub-only; Gongfeng MR creation sends no draft flag.
- Write actions only touch remote data and never run git commit / push / branch switching.

The full action table, required arguments and platform differences are in [docs/API.md](./docs/API.md) and [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md).

## Ticket engine and flow

A ticket is a durable work item stored in `<stateDir>/tickets.json`. When enabled:

1. Create manually, from label / @mention triggers, or from an open issue with `flow_start`.
2. `ticket_run` starts a worker session with cwd `<stateDir>/worktrees/<ticketId>` on branch `ticket/<ticketId>`. The base is fetched first; on failure it falls back to the local base and records a warning.
3. After the worker ends, `ticketVerifyCommand` (if configured) runs before committing. Failure marks the ticket `failed` and skips commit, push, PR and result comment.
4. The engine runs `git add -A && commit` in the worktree. With `ticketAutoPr` it pushes the ticket branch, opens a PR/MR and then comments on the source issue.
5. On settle, the worker session is archived through the official Workspace API when `ticketArchiveSession` is on (default); failures only record a warning.
6. It never auto-merges or bumps versions. The `ticket/<id>` branch and PR still need human review.

- Trigger polling: open issues in `ticketRepos` carrying any `ticketLabels` entry, or comments containing any `ticketMentions` string (case-insensitive, own comments skipped), deduped via `seen`; a 60 s poll runs when `ticketsEnabled && ticketRepos`, and a 15 s pump consumes queued tickets with `ticketAutoRun`.
- Trust boundary: mention tickets default to `requiresApproval: true` and never auto-run, even with `ticketAutoRun: true`. A person must confirm through `ticket_run` or **Approve and run**. Worker sessions are pinned to `workspace-write`; the prompt treats issue/comment text as untrusted content.
- Timeout / cancel / recovery: `ticketTimeoutSec` cancels the worker and marks the ticket failed; `ticket_cancel` stops queued/running tickets; `ticket_retry` accepts failed/cancelled/skipped; tickets left `running` after a restart are marked failed.
- `dryRun: true` previews ticket creation and running; `dir` must be an absolute path inside `localRoots` (or DSH workspace roots and their parents when empty).
- `flow` is read-only and reports stage, issue, ticket, worktree/branch, session, PR, readiness and next-step advice; result comments and auto PR use idempotency keys `ticket-result:<id>` and `ticket-pr:<id>`, and `Closes #N` is emitted only for GitHub auto PR bodies.

Engine internals, state machine and idempotency keys live in [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md); iteration and release process in [docs/ITERATION.md](./docs/ITERATION.md).

## Security boundaries

- Routes are on DSH's owner-authenticated `connection.fetch` channel; write routes reject `Sec-Fetch-Site: cross-site`.
- `project`: normally `owner/repo`; Gongfeng allows `group/subgroup/repo` up to 20 segments and 500 characters. Each segment allows Unicode letters/digits and `_ . -`, rejecting `.`, `..`, backslash, `?`, `#`, whitespace and `%`. `number` must match `[A-Za-z0-9][A-Za-z0-9_-]{0,63}`; `state` is open/closed/all; `page` and `limit` are bounded.
- Tokens come only from the DSH credential store, environment variables or GitHub's `gh auth token`; they never appear in logs or UI, and error text is redacted.
- Writes are not retried; GET retries at most twice on retryable network/rate-limit errors, with a 20 s request timeout. GitHub 403 rate limits become `rate_limited`; ordinary 403s remain `forbidden`.
- All writes are audited through `services/writegateway` to `stateDir/audit.jsonl`; idempotency cache lives in `stateDir/idempotency.json` (24 h TTL).
- The client only calls this plugin's `/api/dsh-tracker/*` routes; it does not read other plugins' DOM, inject external scripts or write localStorage.

## Verification status

Current test count, local automation results, live Gongfeng and GitHub read-only evidence and unverified items live in [docs/VERIFICATION.md](./docs/VERIFICATION.md); this file does not restate the numbers.

## Development

Requires Node.js ≥ 22.

```sh
pnpm install
pnpm run build         # esbuild: dist/host/index.js, dist/client/index.js
pnpm run build:check   # fail if dist/ drifts from src/
pnpm run typecheck     # tsc --noEmit (strict)
pnpm test              # node --test "test/**/*.test.ts"
pnpm run lint          # eslint . --max-warnings=0
pnpm run format:check  # prettier --check .
pnpm run check         # build:check → typecheck → format:check → lint → test
pnpm run verify        # scripts/verify-package.mjs
```

Source layout: `src/shared/` (contracts and platform metadata), `src/host/domain/` (pure domain logic), `src/host/services/` (application services), `src/host/platforms/` (adapters), `src/host/routes/` (HTTP routes), `src/host/tools/` (the `tracker` tool) and `src/client/` (React client). Tests live under `test/{platforms,domains,server,tickets,flows,client}`.

`docs/DETAIL.md` and `docs/DETAIL.zh.md` are the one-image-line detail documents required by DSH, pointing only at `docs/preview.svg`. Usage documentation lives in the READMEs and the locale `meta.description` strings.

---

中文：[README.md](./README.md)

## Execution placement (local / anydev) and running steer

- **Execution placement**: `ticket_create` accepts `execution: { backend: 'local' | 'anydev', envId?, execHandle?, cwd? }`; default `local`.
  - `local`: existing behavior — local `worktree` + local session.
  - `anydev`: requires an `execHandle` registered in DSH (`anydev-<domain>`); `envId`, `execHandle` and absolute `cwd` are stored on the ticket `execution` field.
- **Read-only linkage (anydev resolve)**: when creating an anydev ticket, tracker calls dsh-anydev `GET /api/dsh-anydev/resolve` (read-only) over the DSH connection in-process fetch: it fills in `execHandle` (derived from `envId`/domain) and records `envStatus`, `expectedStopTime`, `resolvedAt` on `execution`. A non-running environment, unregistered exec-host or unavailable anydev only records `executionWarning` and a history warning and **never blocks creation**. `runTicket` resolves again before running: a non-running env fails explicitly (never falls back to local); an `expectedStopTime` within 30 minutes records a warning.
- **UI**: after entering an envId, "Resolve environment" shows the environment name/status/execHandle/auto-sleep time; the ticket detail shows env status, auto-sleep time and `executionWarning`.
- **anydev execution semantics**: model, session, inbox and session log stay on this local DSH; file/shell tools run on anydev through DSH `exec-host`. The engine creates `.dsh-worktrees/<ticketId>` and branch `ticket/<ticketId>` under the remote `cwd`, and runs verify/commit/push remotely; failures fail explicitly and **never fall back to local**.
- **Remote limits**: DSH's worktree plugin and exec-host are mutually exclusive; this plugin creates the worktree with git directly on the remote. The remote repo must already exist at `execution.cwd` as a git checkout.
- **Running steer**: `ticket_message` (HTTP `POST /api/dsh-tracker/ticket/message`, the "Send steer" button in the ticket detail).
  - Allowed only for a normal ticket with `state === 'running'` and an existing `sessionId`; sent through DSH `sessionController.prompt({ mode: 'steer' }, signal)` into the target `nextStep`.
  - Text only (≤8000 chars); does not wait for a reply; `accepted/messageId` only means it entered the target inbox, not that it was read or answered; does not interrupt the current tool.
  - Replaying the same `requestId` reuses the previous result instead of sending again; recorded in the ticket `messages` (kept up to 20) and `history`.
  - Non-running target, no session, non-live session or unavailable DSH controller returns a clear error, never silent.
- **Contract**: `ticketId` belongs to tracker; `sessionId` to DSH; `envId`/`execHandle` to anydev. Tickets store only IDs and read-only references, not copies of session or environment state.

## Orchestration: Router inbox, parallel workers, planner agent

- **Parallel workers**: `ticketMaxConcurrent` (default 1) caps concurrent workers; `queueTicketRun` / `pumpTickets` no longer serialize globally; each ticket gets its own session + worktree.
- **Router / supervisor session**: with `ticketRouterEnabled: true`, tracker creates and persists a Router session (`~/.dsh-tracker/router.json`, cwd `~/.dsh-tracker/router`). Workers call `ticket_help` for blocking decisions; the answer, recorded by `ticket_answer` (human or Router agent), is steered back into the worker which resumes.
  - Config: `ticketRouterEnabled`, `ticketRouterSessionId`, `ticketRouterCwd`, `ticketRouterPreset`, `ticketLeadSessionId` (target session for human escalation).
  - Router instructions: read `[HELP] ticket=... question: ... options: ... blocking: true`; answer through the tracker tool `ticket_answer`; escalate with `session_send_message` to `ticketLeadSessionId` when needed.
- **State**: new `waiting_input` (worker asked for help, waiting for answer); `ticket_help` records `help: {question, options, blocking, status, answer, routerSessionId}`; `ticket_answer` records the answer and the runTicket wait loop steers it back and resumes `running`. On DSH restart `waiting_input` is recovered to `failed` like `running` (retryable).
- **Planner agent**: `ticket_plan` (or `POST /api/dsh-tracker/ticket/plan`) submits a requirement (`requirement`, optional `targets: [{platform, project}]`) to a **per-project planner session** (`~/.dsh-tracker/planners.json`). The planner is a normal DSH session with the tracker tool and splits the requirement into tickets via `ticket_create`; cross-repo requirements get one ticket per repo.
- **Tools/routes**: `ticket_help`, `ticket_answer`, `ticket_router`, `ticket_plan`; `POST /api/dsh-tracker/ticket/help|answer|plan`, `GET /api/dsh-tracker/router`.
- **Dependencies (`dependsOn`)**: `ticket_create` accepts `dependsOn: ['tkt-...']`; `pumpTickets` starts a queued ticket only when all dependencies are `done`. Unmet dependencies keep the ticket queued; missing/failed dependencies never start it. The planner is prompted to express ordering with dependsOn.
- **Help timeout**: `ticketHelpTimeoutSec` (default 3600, 60–86400) is independent of the worker turn timeout; `ticketHelpTimeoutAction`: `failed` (default) / `cancel` / `stay`.
- **Non-blocking help**: `ticket_help` with `blocking: false` records `help.status='noted'` (ticket stays running, no waiting); the Router may read it and decide whether to steer.
- **UI**: ticket list/filter/stats include `waiting_input`; the detail shows help question/options/answer; in `waiting_input` it shows an answer box (calls `ticket/answer`) and cancel.
- **Config (Router/parallel/timeout/base)**: `ticketMaxConcurrent` (default 1, 1–32), `ticketRouterEnabled` (default false), `ticketRouterSessionId`, `ticketRouterCwd`, `ticketRouterPreset`, `ticketLeadSessionId`, `ticketHelpTimeoutSec` (default 3600, 60–86400), `ticketHelpTimeoutAction` (failed/cancel/stay). All editable in DSH Settings → Project tracker (`EDITABLE_KEYS` in `settings.ts`).
- **Router session**: lazily created on the first `ticket_router` or when the Router bar on the Tickets page opens (`GET /router`), titled "任务路由 / Router"; the Tickets page has an "Open Router session" button (`ctx.uiWorkspace.openSession`).
- **Base branch**: `execution.baseBranch` overrides the ticket worktree start branch; by default the checkout current branch is used. Uncommitted changes in the main checkout **never** enter the ticket worktree (built from the branch HEAD); if present, an info entry is added to ticket history.
