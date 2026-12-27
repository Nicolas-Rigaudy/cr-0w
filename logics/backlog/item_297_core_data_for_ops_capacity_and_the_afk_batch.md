## item_297_core_data_for_ops_capacity_and_the_afk_batch - Core data for Ops capacity and the AFK batch
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95%
> Confidence: 90%
> Progress: 90%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Close the core data gaps the Desk and Ops rebuild needs: slot holders, AFK batch state, quota history, failure cause, run state.
- Keywords: nest, desk, ops, redesign, item_293
- Use when: crow-core work feeding item_295 and item_296.
- Skip when: Nest UI work.

# Problem
- The live data map of 2026-11-25 shows gaps: the butler run is not counted in dispatch.slots, there is no AFK batch state or order, no quota history for the 5h lanes, failed missions have why=done, runs[].state is null, stopped and failed are folded into why.
- Design source: vault CR-0W/Research/nest-desk-ops/desk-ops-model.md (Owner picks 2026-11-25) and the approved sketches in that folder; mockup tools/nest/scripts/mockups/desk-ops.html.

# Scope
- In:
  - dispatch.slots lists holders per slot and an outside-slots list (butler run).
  - AFK batch state in core: ordered jobs, edit, remove, reorder, start now, start at; routes for each.
  - Quota history per account over the 5h window (samples for the lane).
  - Failure cause recorded on failed missions.
  - runs[].state filled; done/stopped/failed kept apart.
- Out:
  - Nest UI (item_295, item_296).
  - A pending-dispatch queue outside the AFK batch.

# Acceptance criteria
- AC1: /api exposes slot holders and outside-slots runs; busy counts match the agents shown.
- AC2: AFK batch routes create, edit, reorder, remove and start a batch, with tests.
- AC3: /api exposes quota samples per account for the current 5h window.
- AC4: A failed mission carries its cause; runs[].state is set; stopped and failed are distinct states.
- AC5: Go tests and lint pass.

# AC Traceability
- req_070-AC -> This backlog slice. Proof: owner picks recorded 2026-11-25.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_070
- Blocks: item_296 (batch actions, capacity lanes)
- Related: item_293 (sketches), item_292
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Build order: item_297 core first, then item_296 and item_295 (independent).
- Progress 2026-12-27, branch `mission/item-297-autopilot`, not on main yet (the item closes once it is):
  - AC1: `dispatch.slots` has `holders` (one row per busy slot) and `outside` (butler, uncounted runs). Proof: tests/test_crow_runs_slots.py, script contract schema `runs`.
  - AC2: `GET /api/queue/batch`, `PATCH /api/queue?id=`, `PUT /api/queue/batch/order`, `POST /api/queue/batch/start`; create and remove are the existing `POST` and `DELETE /api/queue`. Proof: internal/queue/batch_test.go, internal/api/batch_test.go.
  - AC3: `GET /api/quota`. Proof: internal/api/quota_test.go.
  - AC4: `runs[].state` keeps done, stopped, failed, stuck, limit and budget apart; the failed mission names its cause. Proof: internal/mission/run_state_test.go.
  - AC5: Go vet and tests, pytest, ruff and shellcheck.
- Decision: the AFK batch is the `tonight` entries of the start queue (item_525), no second store. Job files are started by the AFK orchestrator, a batch start leaves them alone.
- The Nest batch view planned in item_296 is obsolete, replaced by the Ops plan lanes (item_444).
- The work feed still shows a stopped run as done: its state vocabulary did not change. `runs[].state` and `finished[].status` hold the difference.
- Skipped: Nest vitest and the full tsc, no `node_modules` in the worktree. `src/data/types.ts` alone type-checks. Run both before landing.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-27T11:30:35.757060+00:00 | cdx | 9b83419a732d4233a86807d9438efd55 | autopilot-item_297_core_data_for_ops_capacity_and_the_afk_batch | succeeded |  |  |

# Audit 2026-12-08
- Progress set to 15%. Built: GET/PUT /api/afk + skip exist in internal/api/queue.go (older, 9e5ba22, item_190); contract Run has Cause. Left: missing AC1 slot holders, AC2 create/reorder/remove/start routes, AC3 quota samples; AC4 unproven
