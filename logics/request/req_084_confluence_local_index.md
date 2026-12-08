## req_084_confluence_local_index - Local searchable Confluence index kept up to date
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.
> Indicators reviewed: 2026-12-08 14:28:58

# AI Context
- Summary: Mirror the configured Confluence spaces into local machine state (metadata + page text), refresh it incrementally, and search it from the hub and from background runs.
- Keywords: confluence, index, mirror, search, sync, docs audit
- Use when: building or changing the Confluence mirror, its refresh, or its search.
- Skip when: editing Confluence pages (that stays with the Atlassian MCP from a session).

# Needs
- Find Confluence content quickly without paging the MCP: a search over titles and text of every page in the configured spaces.
- Keep it current with no manual step: incremental refresh by page version.
- Let background runs read it: runs have no MCP and no network tools, so the mirror must be plain files under local/state.
- First user: a docs audit (which reference pages are stale). The audit itself is private and lives in the owner's notes.

# Context
- Hub scripts already read Atlassian over REST with a scoped token from the keyring (bin/crow_sprint.py, runbooks/service-tokens.md). The Jira token has no Confluence scope: a second scoped token is needed (read:page:confluence, read:space:confluence, read:hierarchical-content:confluence).
- Config (site, cloud id, user, spaces, keyring name) goes in local/confluence.yaml; nothing private outside local/.

# Acceptance criteria
- AC1: One command syncs every page of the configured spaces into local/state/confluence/ (index.json + one text file per page), fetching only pages whose version changed since the last sync.
- AC2: A search command returns matching pages (id, title, space, path, last modified, author, URL) by title or text, usable by runs with shell read only.
- AC3: The sync runs on a schedule and on demand, keeps the last good mirror on error and records why.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed: the owner creates the Confluence token (crow secret set crow-confluence).

# Companion docs
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- `bin/crow_sprint.py`
- `runbooks/service-tokens.md`

# Backlog
- item_389_confluence_index_sync_script

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
