## item_357_ops_timeline_stops_counting_an_overnight_idle_lane_as_active - Ops timeline stops counting an overnight idle lane as active
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85
> Confidence: 80
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Ops timeline labels the gap before a terminal line with the last live state, so an idle overnight lane stops counting as active.
- Keywords: ops, timeline, statelog, logSpans, terminal, overnight, active time
- Use when: fixing span states in crow-core ops statelog.
- Skip when: the axis start (fixed 2026-12-03, 8372bc5).

# Problem
- `internal/ops/statelog.go` `logSpans` gives the span before a terminal line the terminal state (`st = ls[i+1].State`). A lane that went idle in the evening and ended in the morning draws from 00:00 as working/done, so about 10 h count as active (seen 2026-12-03 on lambda).

# Scope
- In:
  - The span before a terminal line keeps its own state; the terminal state marks only the end point.
  - Idle or waiting spans do not count toward active time in the lane totals.
  - Go test with an overnight idle lane ending at 09:50.
- Out:
  - Timeline layout. Recovering past days already shown.

# Acceptance criteria
- AC1: An overnight idle lane counts 0 active hours before its morning activity (Go test).
- AC2: Today's live Ops page shows no lane active from 00:00 without a working line.

# AC Traceability
- request-AC -> This backlog slice. Proof: AC1.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Request: req_063_nest_pages_and_inbox_as_the_home_for_everything_that_waits.
- Related: item_257 (core serves the ops lanes).

# Priority
- Priority: Medium
- Rationale: Wrong numbers on the Ops page; small fix.

# Notes
- Created 2026-12-03 from the owner's request in the hub session. Order (owner 2026-12-03): Inbox chain 348 → 350 (+356) → 351 → 352 right after item_343, before item_222.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |


- 2026-12-15: logSpans keeps each span's own state, a terminal line only ends it (statelog.go, Go test TestLogSpansOvernightIdleStaysIdle). AC2 is served by crow-core from the log, so it shows once the running core is rebuilt; not checked on the live page in this run.
