## item_366_nest_quick_buttons_for_routines_ready_items_and_rescue - Nest quick buttons for routines, Ready items and rescue
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 35%
> Complexity: Medium
> Theme: automation
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: nest, quick, buttons, routines, ready, items, rescue
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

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

# Audit 2026-12-08
- Progress set to 35%. Built: tools/crow-core/internal/api/queue.go:15 POST /api/routines/{unit}/{verb}; api/jobs.go Paused; nest startItem.ts Run now (item_190 9e5ba22). Left: routine run/pause/resume + Ready-item launch exist; no rescue route/button in core or Nest
