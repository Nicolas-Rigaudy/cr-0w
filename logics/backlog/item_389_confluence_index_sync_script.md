## item_389_confluence_index_sync_script - Confluence index sync and search script
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-08 14:28:59

# AI Context
- Summary: bin/crow-confluence (sync, search, status) mirroring configured Confluence spaces into local/state/confluence/, with a daily timer.
- Keywords: confluence, index, sync, search, script, keyring
- Use when: implementing the Confluence mirror.
- Skip when: editing Confluence pages.

# Problem
- No local copy of Confluence: every lookup pages the MCP, and background runs cannot read Confluence at all.

# Scope
- In:
  - `bin/crow-confluence sync [--full]`: REST v2 on `https://api.atlassian.com/ex/confluence/<cloudId>/wiki/api/v2`, Basic auth email:token from the keyring (`crow_lib.secret_lookup`, service from config, default `crow-confluence`). List pages per space (cursor paging), compare version numbers with index.json, fetch body (storage format) only for new or changed pages, convert to plain text, write `local/state/confluence/pages/<id>.txt`, drop pages that disappeared.
  - index.json per page: id, space, title, parent id, ancestor titles (path), version, last modified, author id, URL, status.
  - `bin/crow-confluence search <query> [--space] [--since] [--json]`: title matches first, then text matches with a one-line snippet.
  - `bin/crow-confluence status`: last sync, page counts per space, error if any.
  - Config `local/confluence.yaml` (site, cloud_id, user, spaces, keyring). Missing config: commands say how to configure, exit 0.
  - systemd user timer (daily) calling sync, plus a line in the brief when the last sync failed or is older than 2 days.
  - Runbook section in runbooks/service-tokens.md (Confluence token scopes) and a short runbook entry for the mirror.
- Out:
  - Writing to Confluence. Attachments. Comments. The audit itself.

# Acceptance criteria
- AC1: With a token and config, `sync` mirrors every page of the configured spaces; a second run fetches no body when nothing changed.
- AC2: `search` finds pages by title and by text and prints id, title, path, last modified and URL; works with no network.
- AC3: A failed sync (no token, 401, network) keeps the previous mirror and `status` shows the error.
- AC4: Tests cover paging, incremental fetch, deletion and storage-to-text conversion with a fake opener (pattern of tests for crow_sprint).
- AC5: Nothing private outside local/ (no site, cloud id, space keys or names in bin/ or tests).

# AC Traceability
- request-AC1 -> AC1. Proof: sync test with fake opener.
- request-AC2 -> AC2. Proof: search test.
- request-AC3 -> AC3 + timer. Proof: error test, timer unit file.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_084_confluence_local_index`
- Primary task(s): `task_042_confluence_index_sync_and_search_script`

# Priority
- Priority: Medium
- Rationale: Unblocks the Confluence docs audit and cheaper lookups from every session.

# Notes
- Dependency: the owner creates a scoped Atlassian API token (Confluence: read:page:confluence, read:space:confluence, read:hierarchical-content:confluence) and stores it with `crow secret set crow-confluence` in a real terminal. The build can start before; the first live sync waits for it.
- Then the audit run reads local/state/confluence/ (plan and report in the owner's notes).
- Task `task_042_confluence_index_sync_and_search_script` was finished via `logics-manager flow finish task` on 2026-12-08.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Tasks
- `task_042_confluence_index_sync_and_search_script`
