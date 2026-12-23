## item_532_queue_log_and_one_report - Queue log and one report
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 80%
> Progress: 0%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: One row per queue decision and one report over any window.
- Keywords: queue log, report, triggers, AFK page, cost
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- AFK, autopilot and manual work report in different places.

# Scope
- In:
  - One log row per decision with source and cost.
  - Triggers: owner returns after 2 hours, queue stops, needs you. Floor of 4 hours outside them.
  - Rows and tables from code, one Sonnet call for the two-line summary.
  - Data for the Work strip per project and the weekly kind table (`item_496_kind_scorecard_per_project_and_week`).
  - The AFK page retires.
- Out:
  - The Nest screens: they follow their approved boards.

# Acceptance criteria
- AC1: Every start, skip, park and land has a row.
- AC2: Each trigger sends one report and the floor holds.
- AC3: The AFK page is gone and its figures are in the report.

# AC Traceability
- AC1 -> this item. Proof: test on a simulated day.
- AC2 -> this item. Proof: tests.
- AC3 -> this item. Proof: search and a report.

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
- Rationale: Queue flow step 8 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.

# Dependencies
- `item_527_matcher_shares_slots_across_projects`
- `item_529_land_stage_reviews_repairs_and_prepares_work_mrs`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-23T22:16:43.857343+00:00 | cdx | f74b212d04b4463a9de71a7df94e36f3 | tonight-item-532 | succeeded |  |  |

