## item_362_daily_review_step_that_approves_dispatches_and_plans - Daily review step that approves, dispatches and plans
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: learning loop
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: daily, review, step, approves, dispatches, plans
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- Approved learnings still need a second ask to start.

# Scope
- In:
  - /learn skill and a /brief section with the count of open items
  - AskUserQuestion per approve item (approve, reject, later)
  - approved small: `crow dispatch` with deny-by-default whitelist, max 2 running, allowed account; queue the rest
  - approved big: Logics backlog item via logics-manager, linked from the store
  - end with a short plan of what started and what is planned
- Out:
  - work-repo push, merge, mail, Teams (hard rules unchanged)

# Acceptance criteria
- AC5: a review of 3 fixture items dispatches the small one, creates a Logics item for the big one, and records the rejection

# AC Traceability
- request-AC5 -> This backlog slice. Proof: AC5: a review of 3 fixture items dispatches the small one, creates a Logics item for the big one, and records the rejection

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_011_daily_learnings_review`
- Architecture decision(s): (none yet)
- Request: `req_078_daily_learnings_review_approve_what_crow_learns_then_plan_and_launch_it`
- Primary task(s): `task_037_orchestrate_the_daily_learnings_review`

# Priority
- Priority: High
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

