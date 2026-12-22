## item_540_the_butler_gives_a_full_answer_within_10_seconds_on_state_questions - The butler gives a full answer within 10 seconds on state questions
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 80%
> Progress: 80%
> Complexity: Medium
> Theme: butler
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Cut the time to the full answer: live state on each message, answer first, long work handed over, an effort setting.
- Keywords: butler, latency, answer, live state, effort
- Use when: building this fix.
- Skip when: the work is another part of `req_094`.

# Problem
- Since the 16:46 fix on 2026-12-22, over 7 messages: first line 5 s, full answer 19 s median, 42 s worst. The first line is usually "I'm checking".
- The answer needs several look-ups in a row and the model thinks after each one. The one answer with no look-up took 6 s.
- The look-ups repeat what the core knows. `butlerArgs` in `tools/crow-core/butler_cmd.go` sets no effort level.

# Scope
- In:
  - Core logs the time to first line and to full answer for each owner message.
  - Core adds a short live state to each owner message: sessions and runs moving, usage per account, what waits on the owner, last launches.
  - Persona: the first line is the answer when the butler knows it.
  - Persona: work past about three look-ups goes to a session or a run.
  - A butler effort setting, same model. Try a lower level on the same ten questions and keep it only if the answers stay right.
  - Measure after each part, in this order.
- Out:
  - A smaller model.

# Acceptance criteria
- AC1: Both times are logged for each owner message.
- AC2: On ten state questions, the full answer comes within 10 s for nine.
- AC3: Asked work is started or handed over within 15 s.
- AC4: The live state stays under 500 tokens and matches the core at send time.

# AC Traceability
- AC1 -> this item. Proof: test.
- AC2 -> this item. Proof: live check, times in the log.
- AC3 -> this item. Proof: live check.
- AC4 -> this item. Proof: test.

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
- Rationale: Fix 2 of 12. Added on the owner's comment: answers are still too slow.

# Notes
- Source: vault `CR-0W/Research/2026-12-22 Butler review.md`. Read the matching problem and fix before building.
- Files: `tools/crow-core/butler_cmd.go`, `tools/crow-core/internal/butler/butler.go`, `persona.md`.
- Built on branch `mission/night-540`, not on main yet: times log, live state, persona, effort setting. AC1 and AC4 are proven by tests. AC2, AC3 and the lower effort trial need the live core (`runbooks/core-service.md`, Butler answer times).

# Dependencies
- `item_539`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T17:27:19.087247+00:00 | cdx | 334f915bb4014c6194351803af71d725 | night-540-fix | succeeded |  |  |
| 2026-12-22T17:15:06.099571+00:00 | cdx | c364b5de72ca4327b6d779992fb07b8e | night-540 | succeeded |  |  |

