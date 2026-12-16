## item_453_queued_work_carries_its_planned_account_and_expected_start - Queued work carries its planned account and expected start
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Queued work carries its planned account and expected start.
- Keywords: core, queue, account, expected start, ops, start card
- Use when: Building this slice.
- Skip when: Other work.

# Problem
- Queued missions have no account and no expected start, so the Ops timeline cannot draw them ahead of now (item_441) and the Start card cannot say when a choice lands (item_443).

# Scope
- In:
  - Core computes, for each queued mission and launch-queue entry, the account it will use (same pick as dispatch: scope rank, policy, quota) and an expected start (next free slot under the cap of 2, account resets, held missions).
  - Exposed in the state API next to the queue (account, expected_start, reason when unknown), recomputed each tick.
  - Core can answer the same for a candidate not yet queued (a Ready item or a Start card choice): "if started now / next free slot, it lands on account X at time T".
- Out:
  - Nest drawing (item_441, item_443).
  - Scheduled starts tonight and every day (item_454).

# Acceptance criteria
- AC1: Every queued entry in the state API has an account and an expected start, or a reason why not.
- AC2: A preview call returns account and expected start for a candidate item without queueing it.
- AC3: Go tests cover the cap, a held account and a quota reset.

# AC Traceability
- Owner picks 2026-12-15 -> This backlog slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_087_see_core_decisions_quota_blockers_and_a_fuller_queue
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Owner decision session 2026-12-15.

# Notes
- Dependencies: None. Blocks item_441 AC2 and the expected start on the Start card (item_443).
- Owner pick 2026-12-15: queued items get account and expected start (over showing routines only).
- Branch `item-453-queue-account`, commit 1f871d28. Not on main yet.
- AC1: `/api/state/ops` queue rows carry `account`, `expected_start` and `reason` for queued missions and for launch-queue entries (new kind `launch`). The forecast simulates the run cap, held missions and 5h/week resets in Go. The account pick stays in Python: `crow_lib.dispatch_pick` is shared by `crow-runs` and the new `crow-accounts plan` (external section `plan`, TTL 60s).
- AC2: `GET /api/queue/preview?project=P[&now=1][&time_min=N]` returns account, expected start and reason without queueing.
- AC3: Go tests in `internal/ops/plan_test.go` cover the cap, a held account, a quota reset, scope from the registry, launch reasons and the preview.
- Tests: `go test ./...` passes. Python: 3 failures in `tests/test_crow_launch_pick.py` (handoff_on_a_full_account_queues x2, launch_turns_remote_control_on) also fail on main; they read the live 5h usage.
- Remains: Nest drawing (item_441, item_443). The plan uses cached cdx status, so a stale reading shows as a wait. Routine and AFK rows carry no account. Interactive sessions do not count against the cap.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T23:41:19.482561+00:00 | cdx | cf2b5ca9fa5f45919b9b6ea96f0d6f43 | item-453-queue-account | running |  |  |

# R1 landing 2026-12-16
- Merged to main by 6ebee365. d68cc7b0 adds the queue preview route and plan section to the core-api brick. Left: Nest drawing (item_441, item_443).
- 2026-12-16 roadmap driver (road_003 R1): closed, /api/queue/preview and plan tests on main; drawing it in Nest is items 441 and 443.
