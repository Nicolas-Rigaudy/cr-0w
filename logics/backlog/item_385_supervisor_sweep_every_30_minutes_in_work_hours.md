## item_385_supervisor_sweep_every_30_minutes_in_work_hours - Supervisor sweep every 30 minutes in work hours
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95
> Confidence: 90
> Progress: 85%
> Branch: merged to main (392b5da, 2026-12-09); sweep routine installed
> Complexity: Medium
> Theme: automation
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The planned supervisor (item_337) reacts to events. A dead process, a lost event or a green PR nobody merges raises no event.
- Keywords: supervisor, sweep, stalled, dead, waiting, unmerged
- Use when: building crow automation (research: vault CR-0W/Research/Automation research - Jarvis vs crow.md)
- Skip when: work outside crow automation

# Problem
- The planned supervisor (item_337) reacts to events. A dead process, a lost event or a green PR nobody merges raises no event.

# Scope
- In:
  - timer every 30 minutes in work hours (default Mon-Fri 09:00-19:00, hours in local config; owner 2026-12-08)
  - no-model pass over runs, missions, inbox, receipts (item_384) and own MRs/PRs: stalled, dead, waiting on the owner, red, approved and green but unmerged
  - findings go to the hub as labelled events (item_337) and to push (item_178)
  - a model run wakes only when a finding has a known fix (item_319), within the background-run whitelist
- Out:
  - acting on work repos beyond reporting
  - merging work MRs

# Acceptance criteria
- AC1: the sweep runs every 30 minutes on weekdays inside configured hours and never outside them
- AC2: a killed run, a stalled run and a green unmerged PR each produce one finding, tested on fixtures
- AC3: the sweep writes its own receipt; with nothing found it sends nothing

# AC Traceability
- AC1 -> `bin/crow-sweep` (`parse_hours`, `is_open`, `calendar`, `install`; `work_hours` in modules/core.yaml, `CROW_HUB_HOURS` overrides). `crow-sweep install` adds the `sweep` routine with OnCalendar `Mon..Fri *-*-* 09..18:00/30`, and `run` skips outside hours. Proof: tests/test_crow_sweep.py `test_hours_follow_the_hub_feed_format_and_give_a_30_minute_calendar`, `test_run_outside_work_hours_skips_and_writes_nothing`.
- AC2 -> `run_findings` (dead pid, stalled flag), `mr_findings` (own MR red, green with no open thread and idle 24h), `inbox_findings` (blocking over 2h), `receipt_findings` (stale/failed routines), `deliver` (once while it lasts). Proof: `test_killed_and_stalled_runs_give_one_finding_each`, `test_green_unmerged_and_red_own_mrs_give_one_finding_each`, `test_waiting_inbox_and_routine_alerts`, `test_deliver_sends_a_finding_once_while_it_lasts`.
- AC3 -> runs through `crow-routine exec sweep`, which writes one receipt per pass (item_384). Nothing found writes no findings line, so the hub feed sends nothing. Findings reach the hub through `tools/crow-core/internal/hubfeed` (`sweep-findings.jsonl` source, kind `crow-core:sweep`). Proof: `test_exec_pass_writes_one_receipt_and_nothing_when_clean`, `test_dry_run_lists_and_writes_nothing`, Go `TestSweepFindingOneLabelledMessage`; triage row in runbooks/hub-events.md.

# Notes
- Not in this slice: push of findings (item_178 is not built yet; it can read the same `sweep-findings.jsonl`) and the model run woken for a known fix (needs a fix catalogue and the background-run whitelist).
- "Approved" MRs: mrs.json carries no approval count for the owner's own MRs; green = pipeline passed, no open thread, idle 24h.
- The timer is not installed by this branch. After merge: `crow-sweep install`.
- tests/test_module_inventory.py fails in the item worktree (a directory it walks is absent there), unrelated to this change.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_012_daily_automation_in_nest`
- Architecture decision(s): (none yet)
- Request: `req_079_daily_automation_prepared_rituals_nest_buttons_push_watchers_evening_card`
- Primary task(s): `task_036_orchestrate_the_crow_multi_agent_channel`

# Priority
- Priority: High
- Rationale: Gaps against Jarvis's automation (nexus #3), owner decisions 2026-12-08.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-09T12:30:25.338590+00:00 | cdx | 68668459eade4e32bd8c6781a44f5f71 | supervisor sweep every 30 min (item_385) | running |  |  |
| 2026-12-09T12:37:13+00:00 | cdx | 68668459eade4e32bd8c6781a44f5f71 | built on branch item-385-sweep | succeeded |  | crow-sweep, hub feed sweep source, tests pass (8 py, go hubfeed) |

