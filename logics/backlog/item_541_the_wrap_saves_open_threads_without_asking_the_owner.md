## item_541_the_wrap_saves_open_threads_without_asking_the_owner - The wrap saves open threads without asking the owner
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
- Summary: Let the wrap turn edit the threads file without a tap.
- Keywords: butler, wrap, guard, permission, threads
- Use when: building this fix.
- Skip when: the work is another part of `req_094`.

# Problem
- The 15:38 wrap on 2026-12-22 took 7 minutes: each edit of the threads file waited for the owner, up to 194 s.
- `decide` in `bin/crow-butler-guard` asks for any shell edit outside the owner's turn. That the wrap turn counts as such is inferred: confirm it first.

# Scope
- In:
  - The wrap turn edits the threads file with no prompt.
  - The wrap prompt names the tool to use for the edit.
- Out:
  - Any other write outside the owner's turn: it still asks.

# Acceptance criteria
- AC1: On a wrap turn, an edit of the threads file passes and an edit of another file asks.
- AC2: One real wrap ends with no prompt.

# AC Traceability
- AC1 -> this item. Proof: test.
- AC2 -> this item. Proof: live check.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_094_butler_fixes_after_the_22_december_review`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Fix 4 of 12.

# Notes
- Source: vault `CR-0W/Research/2026-12-22 Butler review.md`. Read the matching problem and fix before building.
- Files: `bin/crow-butler-guard`, wrap prompt in `tools/crow-core/internal/butler/butler.go`.

# Dependencies
- (none)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
