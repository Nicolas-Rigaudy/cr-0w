## item_531_failure_classes_progress_watch_and_repair_once - Failure classes, progress watch and repair once
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 80%
> Progress: 0%
> Complexity: High
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Code sorts failures; the supervisor repairs once and owns the root cause.
- Keywords: failure, stall, receipt, repair, supervisor, R4-VN
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- A failed run needs an agent to work out what happened, even for a limit or a hub-side error.

# Scope
- In:
  - Classes in code: hub-side reruns, limit requeues, red, blocked or question goes to R4-VN.
  - Progress watch every 30 minutes: receipts, commits, cdx stall fields. More than 3 notices an hour from a session is a flag.
  - R4-VN: one repair per cause, second failure to the Inbox, same cause twice writes a follow-up item.
- Out:
  - Push, merge, mail or approval by R4-VN.

# Acceptance criteria
- AC1: Each class has a recorded failure that takes the right path.
- AC2: A stalled run is flagged within 30 minutes.
- AC3: A second failure reaches the Inbox with both causes.

# AC Traceability
- AC1 -> this item. Proof: `test_each_recorded_failure_takes_its_path` on `tests/fixtures/run-failures.jsonl`, `TestClassedFailureWakesTheOneWhoActs`.
- AC2 -> this item. Proof: `TestAStalledRunIsFlaggedWithin30Minutes`, and `TestRecordedHeldDriversReachTheInbox` for held sessions.
- AC3 -> this item. Proof: `test_a_second_failure_reaches_the_inbox_with_both_causes`.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_093_queue_flow_one_code_queue_and_a_daily_groomer`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Queue flow step 7 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.
- Branch: `mission/night-531`, not landed yet. The item stays in progress until its commits are on main.
- The watch runs at every core tick with its own time limits, so a flag never waits for a 30-minute pass.
- Live proof still open: a real session held on a prompt with core on the new build.

# Dependencies
- `item_529_land_stage_reviews_repairs_and_prepares_work_mrs`
- `item_530_child_events_fire_only_on_a_real_state_change`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-23T09:02:16.758242+00:00 | cdx | 03d9393bf3484a1a868f5cf8e4806269 | night-531-fix | succeeded |  |  |
| 2026-12-23T08:45:57.439865+00:00 | cdx | 820712683f5f4737a53b5400c76989d1 | night-531 | succeeded |  |  |

