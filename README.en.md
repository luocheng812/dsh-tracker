# Project tracker (dsh-tracker)

> Source: https://github.com/luocheng812/dsh-tracker · Issues: https://github.com/luocheng812/dsh-tracker/issues

One DeepSeek Harness (DSH) panel for local git state and the issues, milestones and pull/merge requests of GitHub, Gitee and Tencent Gongfeng (git.woa.com). The default view is the local repositories; remote actions are opt-in, and writes are off by default.

Current version: **0.1.1**. Sources are TypeScript under `src/`; generated bundles live in `dist/` and are not committed. Documentation map:

- Usage and configuration: this file
- HTTP API reference: [docs/API.md](./docs/API.md)
- Code structure and platform contract: [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- Team workflow: [docs/ITERATION.md](./docs/ITERATION.md)
- Verification scope and unverified items: [docs/VERIFICATION.md](./docs/VERIFICATION.md)
- Changelog: [CHANGELOG.md](./CHANGELOG.md)

## Feature overview

| Tab | What it shows | Network |
| --- | --- | --- |
| My projects | Local git repositories: branch, uncommitted changes, unpushed commits, ahead/behind, recent commits, branches and remote; configurable attention rules | No — local git only |
| Remote issues / PRs | Repositories, issues, milestones, PRs/MRs, diffs, CI checks, submitted reviews, inline comments and merge readiness | Yes |
| Tickets | Durable ticket queue; create, run, cancel, retry, scan triggers; worker summary and history | Yes (worker / result comment) |
| Waiting on me | Cross-repo read-only inbox; a What changed since I last looked strip | Yes |
| Review | Cross-repo milestone progress summary; weekly / standup Markdown digest | Yes |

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

- UI actions are driven by each adapter's `CAPABILITIES`, not by platform-name branches.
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

### Review

- Milestone progress summary: walks visible repositories of connected platforms and returns per-row `percent` (0 when `total=0`), `overdue`, `openIssues` and `closedIssues`; a failed repository goes into `errors[]`.
- Weekly / standup digest: last N days (1–30, default 7) of merged PRs, closed issues and newly opened PRs/issues as Markdown. GitHub is the only data source; the UI offers 7 / 14 / 30 days and Copy Markdown.

### Tickets

- Off by default (`ticketsEnabled: true` enables it). States: queued / running / done / failed / cancelled / skipped.
- Detail shows state, trigger, branch/worktree, worker session, PR, verification result, errors/warnings, summary and history.
- Actions: create, create-and-run, run, cancel, retry, scan triggers. Each run uses an independent DSH worker session and git worktree. Tickets never auto-merge or bump versions.
- Full behaviour and security boundaries are under **Ticket engine and flow** below.

## Settings

The settings page edits tokens, write policy, `localRoots`, attention rules, the ticket engine and per-platform connection settings. Saving policy uses DSH `configEditor.edit()` to write the profile and hot-reloads the plugin. Saving a token writes the DSH credential store and does not reload configuration.

### Tokens

- GitHub: `TRACKER_GITHUB_TOKEN`; env fallback `GITHUB_TOKEN`; with neither, the `gh auth token` fallback.
- Gitee: `TRACKER_GITEE_TOKEN`; env fallback `GITEE_TOKEN`.
- Gongfeng: `TRACKER_GONGFENG_TOKEN`; env fallback `GONGFENG_TOKEN`; sent as `PRIVATE-TOKEN`.
- The page shows configured / not configured, source and a mask, never the full token. Plaintext token fields in config are ignored.

### Main configuration keys

| Key | Default | Meaning | Editable in Settings |
| --- | --- | --- | --- |
| `writeEnabled` | `false` | Allow writes (UI and host routes) | yes |
| `agentWrites` | `false` | Allow `tracker` write actions (also needs `writeEnabled`) | yes |
| `dryRun` | `false` | All writes return a plan without upstream writes | yes |
| `allowRepos` | `[]` | Writable repository allowlist; empty = unrestricted. Gongfeng supports nested `group/subgroup/repo` | yes |
| `allowHosts` | `[]` | Extra allowed API hostnames (needed for non-built-in hosts) | yes |
| `localRoots` | `[]` | Local scan roots (one absolute path per line) | yes |
| `localAttentionBehind` / `localAttentionNoUpstream` / `localAttentionStaleDays` | `false` / `false` / `0` | Extra attention rules | yes |
| `ticketsEnabled` | `false` | Enable the ticket engine | yes |
| `ticketAutoRun` | `false` | Start newly queued label/manual tickets immediately; mention tickets still need explicit approval | yes |
| `ticketAutoPr` | `false` | After the worker commits, push the ticket branch and open a PR/MR | yes |
| `ticketCleanup` | `false` | After done, remove the worktree and local ticket branch (unpushed commits without a PR are kept) | yes |
| `ticketVerifyCommand` / `ticketVerifyTimeoutSec` | empty / `600` | Pre-commit command run in the worktree and its timeout (10–3600 s) | yes |
| `ticketLabels` / `ticketMentions` / `ticketRepos` | `[]` | Trigger labels, mention strings and scanned repos (`owner/repo` or `platform:owner/repo`; Gongfeng may be nested) | yes |
| `ticketPreset` / `ticketTimeoutSec` | `standard` / `1200` | Worker session preset and timeout (30–3600 s) | yes |
| `github` / `gitee` / `gongfeng` | enabled | Per-platform `enabled`, `tokenRef`, `apiBase` (`ghCommand` for GitHub) | yes |
| `stateDir` | `$LOCALAPPDATA/dsh-tracker` or `~/.dsh-tracker` | Audit, idempotency, cursors, local prefs, ticket queue and worktrees | no (`TRACKER_STATE_DIR` or YAML) |

Example in the profile's `cordis.patch.yml`:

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

| Action | Required | Purpose |
| --- | --- | --- |
| `status` | — | Connected accounts, write policy and capabilities |
| `projects` | — | Visible repositories (optional `platform`, `q`, `page`, `limit`) |
| `issues` / `issue` | `platform`, `project` (`number` for detail) | Issue list / detail with comments |
| `pulls` / `pull` | `platform`, `project` (`number` for detail) | PR/MR list / detail with recent comments |
| `pull_checks` | `platform`, `project`, `number` | CI checks for the PR head (`state=none` is not a pass) |
| `pull_reviews` | same | Submitted reviews (GitHub, Gongfeng; Gitee unsupported) |
| `pull_review_comments` | same | Inline review comments (GitHub, Gitee) |
| `pull_readiness` | same | Read-only merge-readiness advice: `ready` / `blockers` / `warnings`; never merges |
| `milestones` | `platform`, `project` | Milestone list (optional `state`) |
| `local` / `local_repo` | — / `dir` | Local repository snapshot / detail |
| `inbox` | — | Cross-repo read-only Waiting on me (GitHub; other platforms unsupported) |
| `changes` / `changes_mark` | — | Changes since the last look / record the local cursor (GitHub data source; `changes_mark` writes local state only) |
| `digest` | — | Weekly / standup Markdown (`days` 1–30, default 7; GitHub only) |
| `milestone_progress` | — | Cross-repo milestone progress summary (optional `state`) |

### Write actions

`issue_create`, `issue_update`, `issue_comment`, `pull_create`, `pull_comment`, `pull_review_comment`, `pull_review`, `pull_merge`, `pull_close`, `pull_ready`, `milestone_create`, `milestone_update`, `milestone_delete`.

- Validation, write gates, `dryRun`, idempotency and audit use the same functions in `services/platform-actions` as the HTTP routes.
- Pass `dryRun: true` for a plan, and `idempotencyKey` to replay a successful write within 24 hours.
- `pull_merge` requires `expectedHeadSha`; a moved or unreadable head is refused.
- Gongfeng only supports `method: "merge"`; Gitee reviews only support `force`; `pull_ready` is GitHub-only.
- Write actions touch remote data only; they do not git commit, push or switch branches.

### Ticket and flow actions

`tickets`, `ticket`, `ticket_create`, `ticket_run`, `ticket_cancel`, `ticket_retry`, `ticket_poll`, `flow`, `flow_start`.

- Reads: `tickets`, `ticket`, `flow`. Other actions need `ticketsEnabled`, `writeEnabled`, `agentWrites` (on the tool side) and `allowRepos`.
- `ticket_cancel` is a safety action: it still needs `ticketsEnabled` but is not behind the write gate.
- `flow_start` needs an open issue and dedupes by `flow:<platform>:<project>#<number>`.

## Ticket engine and flow

A ticket is a durable work item stored in `<stateDir>/tickets.json`. When enabled:

1. Create manually, from label / @mention triggers, or from an open issue with `flow_start`.
2. `ticket_run` starts a worker session with cwd `<stateDir>/worktrees/<ticketId>` on branch `ticket/<ticketId>`. The base is fetched first; on failure it falls back to the local base and records a warning.
3. After the worker ends, `ticketVerifyCommand` (if configured) runs before committing. Failure marks the ticket `failed` and skips commit, push, PR and result comment.
4. The engine runs `git add -A && commit` in the worktree. With `ticketAutoPr` it pushes the ticket branch, opens a PR/MR and then comments on the source issue.
5. It never auto-merges or bumps versions. The `ticket/<id>` branch and PR still need human review.

- Trigger polling: open issues in `ticketRepos` carrying any `ticketLabels` entry, or comments containing any `ticketMentions` string (case-insensitive, own comments skipped), deduped via `seen`. With `ticketsEnabled && ticketRepos`, polling runs every 60 s; with `ticketAutoRun`, a 15 s pump consumes queued tickets.
- Trust boundary: mention tickets default to `requiresApproval: true` and never auto-run, even with `ticketAutoRun: true`. A person must confirm through `ticket_run` or **Approve and run**. Worker sessions are pinned to `workspace-write`; the prompt treats issue/comment text as untrusted content.
- Timeout / cancel: `ticketTimeoutSec` cancels the worker and marks the ticket failed. `ticket_cancel` stops queued/running tickets; `ticket_retry` accepts failed/cancelled/skipped.
- `dryRun: true`: `ticket_create` returns a plan without writing the queue; `ticket_run`/`ticket_retry`/`ticket_poll` preview only. `runTicket` may commit locally but never pushes, opens a PR or comments.
- `dir`: when supplied it must be an absolute path inside `localRoots` (or DSH workspace roots and their parents when `localRoots` is empty), otherwise `forbidden`.
- Restart recovery: tickets left `running` by a previous process are marked failed and can be retried with `ticket_retry`.
- Minimal flow view: `flow_start` creates a ticket and returns the flow; `flow` is read-only and reports stage, issue, ticket, worktree/branch, session, PR, readiness and next-step advice. Stages are derived from ticket fields; there is no extra state store.
- Result comment and auto PR use idempotency keys `ticket-result:<id>` and `ticket-pr:<id>`. `Closes #N` is emitted only for GitHub auto PR bodies.
- Platform notes: Gongfeng MR creation has no draft flag; Gitee/Gongfeng review and merge differences are listed in the capability table above.

## Security boundaries

- Routes are on DSH's owner-authenticated `connection.fetch` channel; write routes reject `Sec-Fetch-Site: cross-site`.
- `project`: normally `owner/repo`; Gongfeng allows `group/subgroup/repo` up to 20 segments and 500 characters. Each segment allows Unicode letters/digits and `_ . -`, rejecting `.`, `..`, backslash, `?`, `#`, whitespace and `%`. `number` must match `[A-Za-z0-9][A-Za-z0-9_-]{0,63}`; `state` is open/closed/all; `page` and `limit` are bounded.
- Tokens come only from the DSH credential store, environment variables or GitHub's `gh auth token`; they never appear in logs or UI, and error text is redacted.
- Writes are not retried; GET retries at most twice on retryable network/rate-limit errors, with a 20 s request timeout. GitHub 403 rate limits become `rate_limited`; ordinary 403s remain `forbidden`.
- All writes are audited through `services/writegateway` to `stateDir/audit.jsonl`; idempotency cache lives in `stateDir/idempotency.json` (24 h TTL).
- The client only calls this plugin's `/api/dsh-tracker/*` routes; it does not read other plugins' DOM, inject external scripts or write localStorage.

## Verification status

Full evidence is in [docs/VERIFICATION.md](./docs/VERIFICATION.md). Summary:

- Verified locally: typecheck, build, lint, format, 353 tests (352 pass, 1 skipped, 0 failed) and package verification.
- Verified live on Gongfeng (read-only): account connection, project list/search, nested-group issue/MR lists, issue/MR detail, MR diff, comments, review list, CI status, readiness and `unsupported` paths.
- Not verified: Gongfeng writes and live GitHub/Gitee calls for this version; the real DSH worker ticket loop after the TypeScript rewrite; a visual walkthrough of the settings UI.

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

`docs/DETAIL.md` and `docs/DETAIL.zh.md` are the one-image-line detail documents required by DSH, pointing only at `docs/preview.svg`. Usage documentation lives in this README and the locale `meta.description` strings.

---

中文：[README.md](./README.md)