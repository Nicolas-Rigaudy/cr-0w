## item_323_nest_schedule_view_of_timers_and_rituals - Nest schedule view of timers and rituals
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 25%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: One Nest list of every timer and ritual (brief, retro, toolwatch, idle watch, event poll) with next run, last result, pause and retime.
- Keywords: schedule, timers, rituals, pause, nest
- Use when: showing or changing scheduled work from Nest.
- Skip when: ritual outputs (item_258 Reports).

# Problem
- Timers live in systemd and are invisible from the phone. Dots has a Scheduled tab with pause and retime.

# Scope
- In:
  - Core reads routines from `crow schedule` (item_234) and exposes them; Nest page lists them with pause, resume and retime.
  - Last result links to its report (item_258).
- Out:
  - Creating new routine kinds from Nest.

# Acceptance criteria
- AC1: Every installed routine shows with next run and last result.
- AC2: Pause and retime from Nest change the timer; tests and shots laptop and phone.

# AC Traceability
- req_074 AC4 -> this slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_074_dots_inspired_crow_reaches_the_owner_and_works_while_idle
- Primary task(s): (none yet)
- - Depends on: item_234_routine_scheduling_with_lock_and_retry

# Priority
- Priority: Low
- Rationale: Visibility; timers already run.

# Notes
- Inspired by the Dots Scheduled tab.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Audit 2026-12-08
- Progress set to 25%. Built: Ops shows routine next (contract/ops.go:48) and pause/resume/run routes (queue.go, item_190, 5ee4691); 4579ff4 routine scheduling+receipts. Left: missing last result per routine view, retime from Nest; no schedule view
