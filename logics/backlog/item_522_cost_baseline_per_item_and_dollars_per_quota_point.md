## item_522_cost_baseline_per_item_and_dollars_per_quota_point - Cost baseline per item and dollars per quota point
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 80%
> Progress: 100%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Log what an item costs today, driver included, and learn dollars per quota point per account.
- Keywords: cost, baseline, quota, limit-samples, driver
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- The cost of the driver session per item is an estimate. The switch to the queue cannot be judged without a baseline.
- Admission by quota % needs the dollars one quota point is worth on each account.

# Scope
- In:
  - One log row per landed item: build, review, repair and driver cost in dollars at list price.
  - Each run cost set against the change in `h5` and `wk` in `limit-samples.jsonl`, giving dollars per quota point per account.
- Out:
  - Changing any cap.

# Acceptance criteria
- AC1: A landed item shows its full cost with the driver share.
- AC2: Each account in use has a dollars per quota point figure with its sample count.
- AC3: A week of rows exists before the queue takes over.

# AC Traceability
- AC1 -> this item. Proof: log row.
- AC2 -> this item. Proof: command output.
- AC3 -> this item. Proof: log dates.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_093_queue_flow_one_code_queue_and_a_daily_groomer`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Queue flow step 1 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.
- It has to run early: it is the figure the last switch is compared with.

- 2026-12-22: built on branch `mission/night-522`. Not merged. Stays open until its commits are on main.
- 2026-12-22, review fixes on the same branch: an item is dated by when it reached main, reopened items are left out, planning repos are resolved, runs that name no single item are summed (43 runs, $39.47 over 7 days), nothing is written without a price table. `log` in a scratch home: 104 item rows, the second call adds none.
- `crow item-cost items|quota|log|install` (`bin/crow-item-cost`, runbooks/cost-audit.md). Landed = the commit on main that sets the doc to Done.
- AC1, last 7 days of real data: 58 items with a trace, $259.66, $4.48 each, driver $133.95 (52%). 7 more items left no trace. $74.74 of the same sessions belongs to no single item.
- AC2, last 14 days of real data: the three accounts in use each have a figure. 5h point $0.21 to $0.27 (27 to 65 samples), weekly point $1.88 to $2.41 (28 to 61 samples). `crow item-cost quota` prints them by account.
- AC3, `log --days 14` in a scratch home: 98 rows, landing dates 2026-12-09 to 2026-12-22. Left: the same backfill on the live state, then the daily routine.
- After landing, from the main checkout: `bin/crow item-cost log --days 14`, then `bin/crow item-cost install`.

# Dependencies
- (none)
- 2026-12-22, night: on main `7e4048fa`. The log holds 14 days (104 items) and the daily timer runs at 06:45. One run of its service under systemd: exit 0, nothing logged twice.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T17:24:02.414767+00:00 | cdx | 10584cedbf3a485ea7b0fbec56d73d05 | night-522-fix | succeeded |  |  |
| 2026-12-22T17:11:18.070595+00:00 | cdx | 79a11a1af63048be86121a7285594e08 | night-522 | succeeded |  |  |

