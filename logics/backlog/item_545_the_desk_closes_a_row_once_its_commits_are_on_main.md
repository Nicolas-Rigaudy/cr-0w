## item_545_the_desk_closes_a_row_once_its_commits_are_on_main - The Desk closes a row once its commits are on main
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 80%
> Progress: 0%
> Complexity: Medium
> Theme: butler
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Close a Desk row when its work is on main, however it landed.
- Keywords: desk, landing, main, row
- Use when: building this fix.
- Skip when: the work is another part of `req_094`.

# Problem
- Rows stay on the Desk after the work is landed by hand.

# Scope
- In:
  - A finished row closes once its branch commits are on main, by commit or by equal patch (`git cherry`).
  - The closed row shows in done with the landing commit.
- Out:
  - Work repos where the MR is not merged.

# Acceptance criteria
- AC1: A branch landed by hand leaves the open panes.
- AC2: A branch with one commit missing from main stays.

# AC Traceability
- AC1 -> this item. Proof: test.
- AC2 -> this item. Proof: test.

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
- Rationale: Fix 8 of 12. Linked to `item_530`.

# Notes
- Source: vault `CR-0W/Research/2026-12-22 Butler review.md`. Read the matching problem and fix before building.
- Files: `tools/crow-core` work rows (`work.go`).

# Dependencies
- (none)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
