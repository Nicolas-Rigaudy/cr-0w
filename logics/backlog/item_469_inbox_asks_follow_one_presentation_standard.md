## item_469_inbox_asks_follow_one_presentation_standard - Inbox asks follow one presentation standard
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: every Inbox ask (crow ask post, Nest Inbox card and detail) follows one presentation standard so the owner can answer from the phone.
- Keywords: inbox, ask, board, options, recommendation, title, summary, none of these
- Use when: changing how crow ask builds an ask or how Nest renders one.
- Skip when: a small question that belongs in AskUserQuestion.

# Problem
- The owner answered the item_465 ask on 2026-12-17: the title ended in "..." and could not be read whole; the summary gave no context; the option cards carried no detail on why each could be good or what research went into it; there was no recommendation.
- The Inbox changes look between asks: sometimes "none of these" shows, sometimes not, sometimes the whole layout differs.
- The owner wants clear rules and patterns so every ask is presented the best way to answer.

# Scope
- In:
  - A written standard for an ask (runbook plus `crow ask post` help): full title, context summary (what, why now, what the answer unlocks), per-option detail and research rationale, one marked recommendation with its reason, "none of these" always present.
  - `crow ask post` validates the standard: refuses an ask with no summary, no recommendation, or an option with no rationale.
  - Nest Inbox: the title wraps and is never cut; one layout for every ask kind (choice, boards, free text); "none of these" rendered by Nest itself, never left to the ask author.
  - Audit the asks in flight and the authors of asks (skills, runbooks, prompts) so they follow the standard.
- Out:
  - The item_465 Ops redo itself (it uses this standard).

# Acceptance criteria
- AC1: The full title is readable on a 390px phone and on the laptop, wrapped, never truncated.
- AC2: Every ask shows a context summary, a detail and rationale per option, and one recommendation with its reason.
- AC3: "none of these" shows on every choice and board ask, from Nest, whatever the ask payload says.
- AC4: Choice, board and free-text asks share one card and detail layout in every theme.
- AC5: `crow ask post` rejects an ask missing the summary, the recommendation or an option rationale, with a message naming the gap.
- AC6: The standard is written in a runbook and linked from the ask skill or runbooks that post asks.

# AC Traceability
- AC1..AC4 -> Nest Inbox render tests at 1440 and 390 in each theme.
- AC5 -> crow ask tests.
- AC6 -> runbook index.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (none, owner order from the Inbox answer on 2026-12-17)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: owner order; blocks the item_465 redo ask.

# Notes
- From the owner's answer to the item_465 ask on 2026-12-17.
- Order: build before the item_465 redo ask is posted.
- Picks (driver, per prefs, 2026-12-17):
  - Core keeps the row text clipped at 200 runes; the reader heading reads the ask's own title from `GET /api/asks/{id}`.
  - Title cap 80 characters, enforced in `crow ask post` with the summary and the option rules (`mission.CheckAskStandard`). `PostAsk` stays lenient for tests and old records.
  - "None of these" is on for every choice ask, old asks included: core accepts an Other card answer on any ask with options, Nest sets `other` when choices exist. The card label reads "None of these", like the board button.
  - Board asks keep the stage note and add a reason list under the strip, so every reason and the recommendation read side by side.
  - Supervisor asks pass a summary (a default naming the child when the agent gives none). The ritual prompt names the standard.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Closing note
- Landed 2026-12-17 in 48c1025b. Go, vitest (106 files, 841 tests), pytest and audit:scroll green. Core rebuilt and restarted, Nest rebuilt and live.
