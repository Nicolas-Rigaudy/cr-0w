## item_454_scheduled_starts_tonight_and_every_day - Scheduled starts: tonight and every day
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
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

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-16T00:31:19.506779+00:00 | cdx | 2aa7eaa70eff4cf5a10110a4dbe3eb62 | item-454-tonight-starts | running |  |  |

