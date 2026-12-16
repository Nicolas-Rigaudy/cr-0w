## item_454_scheduled_starts_tonight_and_every_day - Scheduled starts: tonight and every day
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
- Summary: Scheduled starts: tonight and every day.
- Keywords: core, schedule, tonight, afk, every day, start card
- Use when: Building this slice.
- Skip when: Other work.

# Problem
- The Start card (item_443) offers Tonight (AFK) and Every day, and core has no way to hold a start for a time or repeat it.

# Scope
- In:
  - Core stores a scheduled start: an item or prompt, project, when (tonight window from the afk settings, or a daily time), account policy.
  - The tick queues it at its time through the same launch queue; expected start from item_453.
  - API to create, list and cancel scheduled starts.
- Out:
  - Start card UI (item_443 adds the two choices once this lands).
  - Autopilot (item_445).

# Acceptance criteria
- AC1: A start scheduled for tonight queues at the AFK window start and shows its expected start before then.
- AC2: A daily start queues once per day at its time and can be cancelled.
- AC3: Go tests cover both.

# AC Traceability
- Owner picks 2026-12-15 -> This backlog slice.
- AC1 -> `internal/schedule` TestTonightStart, TestTonightQueuesAtWindowStart; `internal/api` TestScheduleAPI (expected start in the create and list replies).
- AC2 -> TestDailyOncePerDayAndCancel, TestRefusedDispatchRetries, TestScheduleAPI (cancel).
- AC3 -> `go test ./...` in tools/crow-core.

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
- Dependencies: After item_453. Blocked until item_453 is on main (keeps autopilot off it).
- Owner pick 2026-12-15: the Start card ships with Start now and Next free slot first; this item adds Tonight and Every day in parallel.
- 2026-12-16 run: built on branch `item-454-tonight-starts` (commit 4c8234c2), rebased on main, not merged. Built on main without item_453: each scheduled start carries its own expected start (`next`), so it does not wait on item_453. Core package `internal/schedule`, API `GET/POST/DELETE /api/schedule`, the core tick hands due starts to `crow-runs dispatch` (launch queue when the account is full). Runbook: core-service.md.
- Open question (Inbox, 20261216-003456-270c08): the AFK window start. No AFK hours existed anywhere; default 23:00 to 07:00 in `local/schedule.json`. A pick other than 23:00 is one line in that file.
- Left: scheduled starts are not rows of the Ops queue (a new queue kind needs Nest menus; skipped to keep Nest untouched). When item_453 lands, a due start could also show the planned account. Live check on the running core after merge.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-16T00:31:19.506779+00:00 | cdx | 2aa7eaa70eff4cf5a10110a4dbe3eb62 | item-454-tonight-starts | running |  |  |

# R1 landing 2026-12-16
- Merged to main by 2ba630e0. ac43f648 adds the schedule routes to the afk brick.
- Owner pick 2026-12-16 (Inbox): tonight starts at 23:00, the built default.
- Left: scheduled starts as Ops queue rows, live check on the running core.
- 2026-12-16 roadmap driver: live round trip on the running core (unix socket): POST /api/schedule tonight -> listed with next 23:00, DELETE -> gone, /api/queue/preview answers. Closed.
