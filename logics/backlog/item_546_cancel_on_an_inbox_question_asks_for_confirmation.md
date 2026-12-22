## item_546_cancel_on_an_inbox_question_asks_for_confirmation - Cancel on an Inbox question asks for confirmation
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 80%
> Progress: 0%
> Complexity: Low
> Theme: butler
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Confirm before an Inbox question is cancelled.
- Keywords: nest, inbox, cancel, confirm
- Use when: building this fix.
- Skip when: the work is another part of `req_094`.

# Problem
- Cancel on an Inbox question acts at once (owner, 2026-12-22 13:43).

# Scope
- In:
  - Cancel opens the existing confirm sheet and names the question.
- Out:
  - Other Inbox actions.

# Acceptance criteria
- AC1: Cancel then back keeps the question open.
- AC2: Cancel then confirm cancels it.

# AC Traceability
- AC1 -> this item. Proof: Nest check.
- AC2 -> this item. Proof: Nest check.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_094_butler_fixes_after_the_22_december_review`
- Primary task(s): (none yet)

# Priority
- Priority: Low
- Rationale: Fix 11 of 12.

# Notes
- Source: vault `CR-0W/Research/2026-12-22 Butler review.md`. Read the matching problem and fix before building.
- Files: Inbox reader in `tools/nest`.

# Dependencies
- (none)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
