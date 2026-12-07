## task_041_core_caches_forge_reads_by_mr_head - Core caches forge reads by MR head
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: Implementation delivery
> Reminder: Update status/understanding/confidence/progress and linked request/backlog references when you edit this doc.
> Owner: core-mr-cache run
> Indicators reviewed: 2026-12-07 15:29:55

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: core, caches, forge, reads, head
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Definition of Done (DoD)
- [x] The backlog scope is implemented.
- [x] Acceptance criteria are covered.
- [x] Validation passes.
- [x] Meaningful waves followed ADR 009: affected docs updated and the repo left commit-ready without automatic commits.

# Backlog
- `item_379_core_caches_forge_reads_by_mr_head`

# Acceptance criteria
- AC1: A second open of the same review answers under 200 ms when the MR did not change.
- AC2: A new push or a posted comment shows on the next open.
- AC3: Go tests for hit, miss on head change, invalidate on act.

# Plan
- [ ] Use `python3 -m logics_manager flow progress task task_041_core_caches_forge_reads_by_mr_head.md --progress <n>%` during multi-wave work.
- [ ] Run `python3 -m logics_manager flow finish task task_041_core_caches_forge_reads_by_mr_head.md` after implementation.

# Validation
- (no validation recorded yet)
- Finish workflow executed on 2026-12-07.
- Linked backlog/request close verification passed.

# Report
- 2026-12-07 merged (0deffcb) and deployed. Review !257 through the tailnet URL: first open 10.2 s cold after restart, one 3.2 s miss while the MR list refreshed, then 0.10-0.18 s over 8 repeat opens (before 2.9 s). Target under 200 ms met.
- Finished on 2026-12-07.
- Linked backlog item(s): `item_379_core_caches_forge_reads_by_mr_head`
- Related request(s): `req_083_nest_answers_every_action_at_once`

# Links
- Request: `req_083_nest_answers_every_action_at_once`
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
