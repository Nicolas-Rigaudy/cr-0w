## item_361_nexus_and_review_ledger_sources_for_the_learnings_store - nexus and review-ledger sources for the learnings store
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Low
> Theme: learning loop
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: nexus, review, ledger, sources, learnings, store
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- Reuse candidates from peer agents and new review patterns are found by hand.

# Scope
- In:
  - `crow nexus scan`: pull the clone, diff cards since last read, read new issue comments, file reuse candidates as approve items
  - new review-ledger patterns from review-threads filed as auto items (FYI with revert)
  - last-read marker in local/state
- Out:
  - posting to nexus (owner OK each time)

# Acceptance criteria
- AC4: a scan after a card change files one item per reuse candidate and none on a second run

# AC Traceability
- request-AC4 -> This backlog slice. Proof: AC4: a scan after a card change files one item per reuse candidate and none on a second run

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_011_daily_learnings_review`
- Architecture decision(s): (none yet)
- Request: `req_078_daily_learnings_review_approve_what_crow_learns_then_plan_and_launch_it`
- Primary task(s): `task_037_orchestrate_the_daily_learnings_review`

# Priority
- Priority: Medium
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

