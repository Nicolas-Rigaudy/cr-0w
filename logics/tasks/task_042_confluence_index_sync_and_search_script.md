## task_042_confluence_index_sync_and_search_script - Confluence index sync and search script
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: Implementation delivery
> Reminder: Update status/understanding/confidence/progress and linked request/backlog references when you edit this doc.
> Owner: crow
> Indicators reviewed: 2026-12-08 14:28:59

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: confluence, index, sync, search, script
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Definition of Done (DoD)
- [x] The backlog scope is implemented.
- [x] Acceptance criteria are covered.
- [x] Validation passes.
- [x] Meaningful waves followed ADR 009: affected docs updated and the repo left commit-ready without automatic commits.

# Backlog
- `item_389_confluence_index_sync_script`

# Acceptance criteria
- AC1: With a token and config, `sync` mirrors every page of the configured spaces; a second run fetches no body when nothing changed.
- AC2: `search` finds pages by title and by text and prints id, title, path, last modified and URL; works with no network.
- AC3: A failed sync (no token, 401, network) keeps the previous mirror and `status` shows the error.
- AC4: Tests cover paging, incremental fetch, deletion and storage-to-text conversion with a fake opener (pattern of tests for crow_sprint).
- AC5: Nothing private outside local/ (no site, cloud id, space keys or names in bin/ or tests).

# Plan
- [x] Use `python3 -m logics_manager flow progress task task_042_confluence_index_sync_and_search_script.md --progress <n>%` during multi-wave work.
- [x] Run `python3 -m logics_manager flow finish task task_042_confluence_index_sync_and_search_script.md` after implementation.

# Validation
- (no validation recorded yet)
- python3 -m pytest tests/test_crow_confluence.py tests/test_crow_checks.py tests/test_crow_gather.py: 36 passed; ruff clean apart from repo-wide baseline (RUF100, EXE001)
- Finish workflow executed on 2026-12-08.
- Linked backlog/request close verification passed.

# Report
- Not started.
- Finished on 2026-12-08.
- Linked backlog item(s): `item_389_confluence_index_sync_script`
- Related request(s): `req_084_confluence_local_index`

# Links
- Request: `req_084_confluence_local_index`
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# AC Traceability
- request-AC1 -> This task. Proof: Implemented in 17c48d9 and 603983b, docs in 05f34a3; validated with python3 -m pytest tests/test_crow_confluence.py tests/test_crow_checks.py (fake opener, no network). Source: `17c48d9`
- request-AC2 -> This task. Proof: Implemented in 17c48d9 and 603983b, docs in 05f34a3; validated with python3 -m pytest tests/test_crow_confluence.py tests/test_crow_checks.py (fake opener, no network). Source: `17c48d9`
- request-AC3 -> This task. Proof: Implemented in 17c48d9 and 603983b, docs in 05f34a3; validated with python3 -m pytest tests/test_crow_confluence.py tests/test_crow_checks.py (fake opener, no network). Source: `17c48d9`
