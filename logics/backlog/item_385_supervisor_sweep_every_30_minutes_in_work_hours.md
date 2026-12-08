## item_385_supervisor_sweep_every_30_minutes_in_work_hours - Supervisor sweep every 30 minutes in work hours
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85
> Confidence: 80
> Progress: 0%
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
- AC1 -> This backlog slice. Proof: AC1: the sweep runs every 30 minutes on weekdays inside configured hours and never outside them
- AC2 -> This backlog slice. Proof: AC2: a killed run, a stalled run and a green unmerged PR each produce one finding, tested on fixtures
- AC3 -> This backlog slice. Proof: AC3: the sweep writes its own receipt; with nothing found it sends nothing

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
