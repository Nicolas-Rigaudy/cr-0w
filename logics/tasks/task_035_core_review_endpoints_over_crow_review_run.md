## task_035_core_review_endpoints_over_crow_review_run - Core review endpoints over crow-review-run
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Complexity: Medium
> Theme: Implementation delivery
> Reminder: Update status/understanding/confidence/progress and linked request/backlog references when you edit this doc.
> Owner: crow
> Indicators reviewed: 2026-11-27 17:13:11

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: core, review, endpoints, over, crow, run
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Definition of Done (DoD)
- [x] The backlog scope is implemented.
- [x] Acceptance criteria are covered.
- [x] Validation passes.
- [x] Meaningful waves followed ADR 009: affected docs updated and the repo left commit-ready without automatic commits.

# Backlog
- `item_299_core_review_endpoints_over_crow_review_run`

# Acceptance criteria
- AC1: Each endpoint maps 1:1 to a crow-review-run subcommand and returns its JSON or its error text.
- AC2: act needs the hash from actions (no blind post).
- AC3: Go tests cover start, decide, act refusal without hash.

# Plan
- [ ] Use `python3 -m logics_manager flow progress task task_035_core_review_endpoints_over_crow_review_run.md --progress <n>%` during multi-wave work.
- [ ] Run `python3 -m logics_manager flow finish task task_035_core_review_endpoints_over_crow_review_run.md` after implementation.

# Validation
- `go test ./...` in tools/crow-core: passed (345 tests, review_test.go covers start, decide, act refused without hash, error passthrough, reads).
- `logics-manager review check`: 0 hits.
- Finish workflow executed on 2026-11-30.
- Linked backlog/request close verification passed.

# Report
- b12da0a: `GET /api/reviews`, `POST /api/reviews/{start,decide,apply,actions,act}` in `internal/api/review.go`, documented in runbooks/core-service.md; review actions added to live-action.schema.json.
- Closeout waits on req_071 AC proof: the request ACs are end-to-end Nest behaviour (item_298, item_301).
- Finished on 2026-11-30.
- Linked backlog item(s): `item_299_core_review_endpoints_over_crow_review_run`
- Related request(s): `req_071_nest_mrs_review_flow_and_visible_session_starts`

# Links
- Request: `req_071_nest_mrs_review_flow_and_visible_session_starts`
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
