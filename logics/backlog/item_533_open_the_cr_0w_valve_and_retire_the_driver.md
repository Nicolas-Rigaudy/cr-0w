## item_533_open_the_cr_0w_valve_and_retire_the_driver - Open the cr-0w valve and retire the driver
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Gate: owner
> Understanding: 90%
> Confidence: 80%
> Progress: 0%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: One day on the queue with no driver session, compared with the baseline.
- Keywords: valve, driver, trial, cost, cr-0w
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- The driver session rereads its context on every turn. The queue is meant to replace it.

# Scope
- In:
  - Owner opens the cr-0w valve for one day with no driver.
  - Cost per landed item compared with the baseline.
  - On the owner OK, the driver runbook retires.
- Out:
  - Opening any other project.

# Acceptance criteria
- AC1: A full day runs with no driver session.
- AC2: The comparison is one report in the Inbox.
- AC3: The driver retires only after the owner answers.

# AC Traceability
- AC1 -> this item. Proof: queue log.
- AC2 -> this item. Proof: ask id.
- AC3 -> this item. Proof: recorded answer.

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
- Rationale: Queue flow step 9 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.
- The gate stays: turning autopilot on is the owner's move.

# Dependencies
- `item_522_cost_baseline_per_item_and_dollars_per_quota_point`
- `item_528_reset_sweep_near_the_weekly_reset`
- `item_531_failure_classes_progress_watch_and_repair_once`
- `item_532_queue_log_and_one_report`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
