## item_548_butler_messages_wait_out_a_login_failure_or_a_limit - Butler messages wait out a login failure or a limit
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-24 10:45:22

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: butler, messages, wait, out, login, failure, limit
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- Deliver a bounded backlog slice for butler messages wait out a login failure or a limit.

# Scope
- In:
  - one coherent delivery slice from the operator request.
- Out:
  - unrelated sibling slices.

# Acceptance criteria
- AC1: The backlog slice stays bounded for butler messages wait out a login failure or a limit.
- AC2: The backlog slice is reviewable and promotable into a task.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.
- request-AC2 -> This backlog slice. Proof: promotable backlog item.
- request-AC3 -> This backlog slice. Proof: delivery chain includes a task-ready backlog item.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- `item_563_messages_and_chats_tell_the_truth` shows a held message as queued with its cause. Holding and sending stay here.
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
