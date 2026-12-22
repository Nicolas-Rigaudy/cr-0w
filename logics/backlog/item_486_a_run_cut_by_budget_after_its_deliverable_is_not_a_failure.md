## item_486_a_run_cut_by_budget_after_its_deliverable_is_not_a_failure - A run cut by budget after its deliverable is not a failure
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 85%
> Confidence: 80%
> Progress: 90%
> Complexity: Medium
> Theme: core
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A mission run that wrote its report and then crossed its USD budget shows FAIL on the Desk and parks the mission. Show it as done with an "over budget" note, take its report, and keep FAIL for runs that broke.
- Keywords: budget, failed, run state, desk, mission tick, report, over budget
- Use when: changing how a run's end cause maps to a Desk state or a mission move.
- Skip when: changing budget amounts per kind.

# Problem
- Owner, 2026-12-18, on run a5059942 (queue-flow research): "maybe we could find another way to tell me this than fail". The run wrote the vault note and `report.v1.md` (contract check passed), then the dispatcher ended it with cause `budget` (default research budget $5, 2.9M context read).
- `tools/crow-core/internal/work/work.go` `finishedState` maps `budget` to `failed`, so the Desk shows a red FAIL row in Needs you with Retry.
- `tools/crow-core/internal/mission/tick.go` (cause `usage_limit` or `budget`) parks the mission as waiting and ignores a report the run already wrote, so its Inbox ask is never posted.

# Scope
- In:
  - S1 Tick: on cause `budget`, when the run's report for the current version exists and passes the contract check, treat it as `done` (take the report, post its questions to the Inbox) and record an incident `over_budget` with the spend and the budget.
  - S2 Desk state: a budget end with an accepted report is `done`, tagged "over budget $X of $Y" in amber. A budget end with no report is a new state "paused: budget" in Blocked (not Needs you as a failure), with Continue (raise the budget once) and Cancel, not Retry.
  - S3 Ops and run detail use the same label. FAIL stays for error, stuck and timeout.
  - S4 Note per-kind spend in the run report footer so the budget defaults can be tuned later.
- Out:
  - Changing default budgets per kind (separate decision once S4 has data).

# Acceptance criteria
- AC1: Replaying run a5059942's events gives mission state with report v1 taken and its ask in the Inbox, and a Desk row "done, over budget".
- AC2: A budget end with no report shows "paused: budget" in Blocked with Continue and Cancel; no FAIL tag.
- AC3: error, stuck and timeout ends still show FAIL with Retry.
- AC4: Go and Nest tests cover the three cases.

# Notes
- Request: (none, owner order from the butler on 2026-12-18, same precedent as item_469).
- Related: item_135 (resume on budget or limit), item_485.
- Branch: mission/item-486-budget-end, S1 to S4 built and tested, not merged. Close once it is on main.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T13:33:50.669832+00:00 | cdx | c9502bd20e914ab09e591a45bc79001f | budget end is not a failure | succeeded |  |  |
| 2026-12-22T11:45:54.249609+00:00 | cdx | b84c795517c54596a6c47b5fe4c3455f | budget end is not a failure | failed |  | limit |

