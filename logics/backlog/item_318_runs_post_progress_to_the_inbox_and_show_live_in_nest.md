## item_318_runs_post_progress_to_the_inbox_and_show_live_in_nest - Runs post progress to the inbox and show live in Nest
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
- Summary: A running run posts short progress items (started, blocked, needs you, done) to the inbox, and Nest shows its terminal live with a Take control button.
- Keywords: run, progress, inbox, live, terminal, nest, take control
- Use when: changing how runs report or how Nest shows a running run.
- Skip when: review runs (they have their own page).

# Problem
- A run speaks only when it ends. Dots shows progress and lets the user open its computer live.

# Scope
- In:
  - Runs append progress events; core turns blocked, needs-you and done into inbox items (FYI for started and done).
  - Nest run page streams the run's terminal output read-only, with Take control from item_103 when it is built.
- Out:
  - Typing into a headless run from Nest.

# Acceptance criteria
- AC1: A run that blocks or ends leaves an inbox item within a minute.
- AC2: Nest shows a running run's output live and stops streaming when it ends.
- AC3: Go and vitest tests; shots laptop and phone.

# AC Traceability
- req_074 AC4 -> this slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed
- Design: mock the live run view and get the owner's OK before building.

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_074_dots_inspired_crow_reaches_the_owner_and_works_while_idle
- Primary task(s): (none yet)
- Related: item_103_take_control_of_a_mission_as_a_logged_manual_gesture

# Priority
- Priority: Medium
- Rationale: Makes background runs trustworthy without the terminal.

# Notes
- Inspired by Dots "Open your Dot's computer".

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-16T00:39:19.427062+00:00 | cdx | 4c7497a8d91645d78e769bf6a597587c | item-318-run-progress | running |  |  |

