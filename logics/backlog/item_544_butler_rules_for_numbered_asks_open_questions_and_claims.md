## item_544_butler_rules_for_numbered_asks_open_questions_and_claims - Butler rules for numbered asks, open questions and claims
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
- Summary: Add working rules to the butler persona.
- Keywords: butler, persona, order, claims
- Use when: building this fix.
- Skip when: the work is another part of `req_094`.

# Problem
- On 2026-12-22 three numbered tasks were done out of order, one question was never answered, and five claims were wrong.

# Scope
- In:
  - Numbered asks run in the given order.
  - A turn ends with the asks still unanswered, if any.
  - "Done" names the check that was run.
  - All failures are read before a cause is given.
- Out:
  - Code changes.

# Acceptance criteria
- AC1: Three numbered asks in one message are done in order.
- AC2: A question sent mid-turn is answered or listed at the end of the turn.

# AC Traceability
- AC1 -> this item. Proof: live check.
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
- Priority: Medium
- Rationale: Fix 7 of 12.

# Notes
- Source: vault `CR-0W/Research/2026-12-22 Butler review.md`. Read the matching problem and fix before building.
- Files: `tools/crow-core/internal/butler/persona.md`.

# Dependencies
- (none)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
