## item_528_reset_sweep_near_the_weekly_reset - Reset sweep near the weekly reset
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 80%
> Progress: 90%
> Complexity: Low
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Spend quota that is about to expire.
- Keywords: reset, sweep, weekly, ask-first
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- Unused weekly quota is lost at the reset.

# Scope
- In:
  - In the sweep window the day share lifts down to `min_room`, the owner reserve drops from 25% to 10% and the account gets one extra slot. Window as in the note's reset sweep answer.
  - Work and personal scope still hold. The log records tokens used and items landed per sweep.
  - For an ask-first account, one Inbox ask in the last 12 hours. No standing flag.
- Out:
  - Starting anything on an ask-first account without that answer.

# Acceptance criteria
- AC1: The sweep starts and ends with the window.
- AC2: An ask-first account gets one ask at most per reset and nothing runs without a yes.

# AC Traceability
- AC1 -> this item. Proof: `test_the_sweep_starts_and_ends_with_the_window` (tests/test_crow_limits.py) and `test_the_sweep_window_lifts_the_day_share_and_adds_a_slot` (tests/test_crow_launch_limits.py).
- AC2 -> this item. Proof: `TestAnAskFirstAccountGetsOneAskPerResetAndNothingRunsWithoutAYes` and `TestAYesStartsTheOfferedItemsUntilTheReset` (tools/crow-core/internal/autopilot/sweep_test.go).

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
- Rationale: Queue flow step 5 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.
- The note lists it in step 7 and says it lands with the matcher.
- Built on branch `mission/autopilot-never-stalls`, not on main yet. Land that branch, do not build it again.
- Added on the owner's ask: `free_resets` in `local/accounts.yaml` names an account and the expiry of a free reset. Until then the account has the sweep limits. No entry changes nothing, and no code uses a reset.
- The caps `max_5h_pct` and `max_week_pct` of a `fallback: auto` account still hold during a sweep.
- How it works: "Reset sweep" in `runbooks/dispatch-background-runs.md` and `runbooks/core-service.md`.

# Dependencies
- `item_527_matcher_shares_slots_across_projects`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-24T09:07:12.919850+00:00 | cdx | bbaa467c4a5f4fe2aaad851fd97c5517 | autopilot-never-stalls | succeeded |  |  |

