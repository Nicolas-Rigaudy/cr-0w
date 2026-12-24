## item_367_push_watchers_for_runs_mrs_quota_and_threads - Push watchers for runs, MRs, quota and threads
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: automation
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-24 10:45:20

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: push, watchers, runs, mrs, quota, threads
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- Failures and blockers are only seen when the owner looks.

# Scope
- In:
  - build on item_178 (phone push) and item_317 (idle watch)
  - run failed, limit-stopped or waiting on the owner: push at once
  - owner's MR: new comment, red pipeline, approval
  - quota 85% on the active account
  - morning push for due or stale threads
  - dedupe and quiet hours
  - own MRs/PRs approved and green but not merged (work: waiting on the owner; personal: auto-merge stalled)
- Out:
  - acting on the alert without the owner

# Acceptance criteria
- AC5: each trigger produces one push with a link into Nest, and none on repeat

# AC Traceability
- request-AC5 -> This backlog slice. Proof: AC5: each trigger produces one push with a link into Nest, and none on repeat

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_012_daily_automation_in_nest`
- Architecture decision(s): (none yet)
- Request: `req_079_daily_automation_prepared_rituals_nest_buttons_push_watchers_evening_card`
- Primary task(s): `task_038_orchestrate_daily_automation_in_nest`

# Priority
- Priority: High
- Rationale: Set by scaffold input or defaulted for grooming.

# Notes
- `item_566_phone_notifications_settle_with_their_item` closes notices when their item ends. New kinds of notice stay here.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
