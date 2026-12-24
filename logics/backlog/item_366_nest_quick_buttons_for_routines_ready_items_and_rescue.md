## item_366_nest_quick_buttons_for_routines_ready_items_and_rescue - Nest quick buttons for routines, Ready items and rescue
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 85%
> Complexity: Medium
> Theme: automation
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Nest buttons for routines (run, pause, resume), starting a Ready item, and moving sessions cut by a usage limit
- Keywords: nest, quick, buttons, routines, ready, items, rescue
- Use when: changing the Ops queue buttons, the rescue route or how a paused routine behaves
- Skip when: working on prepared rituals (item_364) or the evening card (item_368)

# Problem
- Starting anything needs a terminal.

# Scope
- In:
  - core routes over crow-routine run/pause/resume
  - launch a Ready Logics item via crow dispatch (deny-by-default whitelist, max 2, allowed account)
  - rescue limit-cut sessions via crow rescue
  - pause per routine
- Out:
  - free-text commands

# Acceptance criteria
- AC4: each button starts its action and the result shows in Nest
- AC7: a paused routine shows as paused and does not fire

# AC Traceability
- request-AC4 -> This backlog slice. Proof: AC4: each button starts its action and the result shows in Nest
- request-AC7 -> This backlog slice. Proof: AC7: a paused routine shows as paused and does not fire

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_012_daily_automation_in_nest`
- Architecture decision(s): (none yet)
- Request: `req_079_daily_automation_prepared_rituals_nest_buttons_push_watchers_evening_card`
- Primary task(s): `task_038_orchestrate_daily_automation_in_nest`

# Priority
- Priority: Medium
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-24T13:19:17.895634+00:00 | cdx | b66c5cfe541f41849fd34bcf03f006d0 | autopilot-item_366_nest_quick_buttons_for_routines_ready_items_and_rescue | succeeded |  |  |

# Audit 2026-12-08
- Progress set to 35%. Built: tools/crow-core/internal/api/queue.go:15 POST /api/routines/{unit}/{verb}; api/jobs.go Paused; nest startItem.ts Run now (item_190 9e5ba22). Left: routine run/pause/resume + Ready-item launch exist; no rescue route/button in core or Nest

# Notes
- Branch: `mission/item-366-autopilot`, not on main yet. The item stays open until it lands.
- AC4, routines: run, pause and resume were already on main (item_190). The reply of Run now stays in the Ops queue status line.
- AC4, rescue: `GET` and `POST /api/rescue/<account>` over `crow-relaunch rescue --json`. One row per account in the Ops queue, a sheet that names each session with an account pick, then the result in the status line. Checked on fixture data by `tools/nest/scripts/rescue-shots.mjs` (laptop and phone, gundam and cyber). On live data only the dry run was checked, with nothing to rescue at that time; no real session was moved.
- Landing review 2026-12-24, three fixes: a refused preview shows its reason, Move has its own pending id, and the reset time is read as epoch seconds (also in the hero scene). Still open: core `work.go` reads `resets_at` as RFC 3339 only and leaves parked sessions out of the work feed on real data (already on main).
- Second landing review 2026-12-24 (run c98187c1), fixed: a headless rescue answers cdx's busy-account question and never waits on a key press; a session is recorded as moved once it is up, else it stays listed with the reason; a blank `--only` is refused; the sheet shows each session's state; the result names the requested sessions that did not move. Tested with a stub cdx on a private tmux server; no real session was moved.
- AC4, Ready items: main has Run now, which opens a session. The background-run start (queued through core) is built on the unmerged branch `mission/item-443-autopilot` and was not rebuilt here. AC4 is complete for this part once that branch is on main.
- AC7: Nest already showed a paused routine as paused. A retry timer left from a failed run could still fire it after the pause: pause now stops those timers, and a paused routine schedules no retry (`tests/test_crow_routine.py`).
- The look of the rescue row reuses the queue rows; the owner has not picked it.
