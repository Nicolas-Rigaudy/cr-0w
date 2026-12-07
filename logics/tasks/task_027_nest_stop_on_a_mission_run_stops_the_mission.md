## task_027_nest_stop_on_a_mission_run_stops_the_mission - Nest Stop on a mission run stops the mission
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: Implementation delivery
> Reminder: Update status/understanding/confidence/progress and linked request/backlog references when you edit this doc.
> Owner: cr-0w
> Indicators reviewed: 2026-12-07 10:14:24

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: nest, mission, run, stops
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Definition of Done (DoD)
- [x] The backlog scope is implemented.
- [x] Acceptance criteria are covered.
- [x] Validation passes.
- [x] Meaningful waves followed ADR 009: affected docs updated and the repo left commit-ready without automatic commits.

# Backlog
- `item_279_nest_stop_on_a_mission_run_stops_the_mission`

# Acceptance criteria
- AC1: One Stop on a running mission ends its run and the mission shows cancelled; the tick does not restart it.
- AC2: Every Nest action reaches core's log with its status.
- AC3: A refused or failed action shows its message on screen.
- AC4: Tests for the sheet and the handler; tsc, vitest and go test pass.

# Plan
- [x] Use `python3 -m logics_manager flow progress task task_027_nest_stop_on_a_mission_run_stops_the_mission.md --progress <n>%` during multi-wave work.
- [x] Run `python3 -m logics_manager flow finish task task_027_nest_stop_on_a_mission_run_stops_the_mission.md` after implementation.

# Validation
- item_279, 2026-12-07: `go test ./...` in tools/crow-core passes (407 passed); `npx tsc --noEmit` clean and `npx vitest run` passes (593 passed) in tools/nest. Live repro after merge, core restart and Nest build: test mission 20261207-research-stoptest, Desk run row Stop then "Stop and cancel the mission". AC1 holds: mission cancelled, run 63e56b20 ended, still cancelled with 1 run after the next tick. AC2 holds: core log `api POST /api/missions/20261207-research-stoptest/cancel 200 254ms`.
- go test passed on 2026-12-07: 407 passed
- Finish workflow executed on 2026-12-07.
- Linked backlog/request close verification passed.

# Report
- Not started.
- Finished on 2026-12-07.
- Linked backlog item(s): `item_279_nest_stop_on_a_mission_run_stops_the_mission`
- Related request(s): `req_068_a_full_work_day_from_nest_without_a_terminal`

# Links
- Request: `req_068_a_full_work_day_from_nest_without_a_terminal`
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# AC Traceability
- request-AC1 -> This task. Proof: covers the stop part of the no-terminal day (Stop from Nest, no crow-runs stop needed), live check 2026-12-07; the full day stays open on req_068.
- request-AC2 -> This task. Proof: live Nest Desk Stop on mission 20261207-research-stoptest on 2026-12-07; mission cancelled, run ended, stayed cancelled after the next tick, core logged cancel 200.
