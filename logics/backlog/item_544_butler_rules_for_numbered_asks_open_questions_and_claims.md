## item_544_butler_rules_for_numbered_asks_open_questions_and_claims - Butler rules for numbered asks, open questions and claims
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 80%
> Progress: 100%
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
- AC1 -> this item. Proof: dry run on 2026-12-22, a throwaway agent on the new persona did three numbered asks in order. Live 2026-12-23 09:05 on the new core: 10 rounds of 10 did all three, in the test chat.
- AC2 -> this item. Proof: same dry run, a second message simulated in the prompt: one question answered, the other listed under "Still open:". Live 2026-12-22 23:44, 12 rounds of three numbered asks plus two questions sent mid-turn: 11 complete, one lost the numbered answers. Core now puts a line before a message that joins a running turn: the earlier asks are still open (`TestAMessageMidTurnSaysTheEarlierAsksAreOpen`). Run again on 2026-12-23 09:05 with that line live: 10 of 10 complete, both mid-turn questions answered each time.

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
- Branch: `mission/night-544`, not on main yet. Live checks need a core rebuild (`go build -o crow-core .` in `tools/crow-core`), a restart and a new butler process.

# Dependencies
- (none)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T22:26:56.020840+00:00 | cdx | 042ae773e21547c88c9f5ec0656ff755 | night-544 | succeeded |  |  |
