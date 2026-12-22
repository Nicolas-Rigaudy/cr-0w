## item_543_land_shows_every_failure_its_step_and_the_elapsed_time - Land shows every failure, its step and the elapsed time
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
- Summary: Show all landing errors at once, and what the landing is doing.
- Keywords: land, desk, errors, progress
- Use when: building this fix.
- Skip when: the work is another part of `req_094`.

# Problem
- On 2026-12-22 Land showed one lint error, and the next one only after a retry.
- A landing shows neither its step nor how long it has run.

# Scope
- In:
  - Every failure of a check in one message.
  - The Desk row shows the step and the elapsed time.
- Out:
  - Repairing the failure: `item_529`.

# Acceptance criteria
- AC1: A branch with two lint errors shows both.
- AC2: A running landing shows its step and elapsed time on the Desk.

# AC Traceability
- AC1 -> this item. Proof: test.
- AC2 -> this item. Proof: screenshot.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_094_butler_fixes_after_the_22_december_review`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Fix 6 of 12.

# Notes
- Source: vault `CR-0W/Research/2026-12-22 Butler review.md`. Read the matching problem and fix before building.
- Files: `tools/crow-core/internal/land/land.go`, Desk row in `tools/nest`.

# Dependencies
- Live check of `item_509` (fix 3 of the request)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
