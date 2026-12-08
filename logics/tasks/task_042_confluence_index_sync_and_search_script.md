## task_042_confluence_index_sync_and_search_script - Confluence index sync and search script
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: Implementation delivery
> Reminder: Update status/understanding/confidence/progress and linked request/backlog references when you edit this doc.
> Owner: crow
> Indicators reviewed: 2026-12-08 14:24:27

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: confluence, index, sync, search, script
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Definition of Done (DoD)
- [ ] The backlog scope is implemented.
- [ ] Acceptance criteria are covered.
- [ ] Validation passes.
- [ ] Meaningful waves followed ADR 009: affected docs updated and the repo left commit-ready without automatic commits.

# Backlog
- `item_389_confluence_index_sync_script`

# Acceptance criteria
- AC1: With a token and config, `sync` mirrors every page of the configured spaces; a second run fetches no body when nothing changed.
- AC2: `search` finds pages by title and by text and prints id, title, path, last modified and URL; works with no network.
- AC3: A failed sync (no token, 401, network) keeps the previous mirror and `status` shows the error.
- AC4: Tests cover paging, incremental fetch, deletion and storage-to-text conversion with a fake opener (pattern of tests for crow_sprint).
- AC5: Nothing private outside local/ (no site, cloud id, space keys or names in bin/ or tests).

# Plan
- [ ] Use `python3 -m logics_manager flow progress task task_042_confluence_index_sync_and_search_script.md --progress <n>%` during multi-wave work.
- [ ] Run `python3 -m logics_manager flow finish task task_042_confluence_index_sync_and_search_script.md` after implementation.

# Validation
- (no validation recorded yet)

# Report
- Not started.

# Links
- Request: `req_084_confluence_local_index`
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
