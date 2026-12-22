## item_522_cost_baseline_per_item_and_dollars_per_quota_point - Cost baseline per item and dollars per quota point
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

# Dependencies
- (none)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
