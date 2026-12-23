## item_549_an_afk_decision_reads_in_full_in_the_inbox - An AFK decision reads in full in the Inbox
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95%
> Confidence: 92%
> Progress: 95%
> Complexity: Low
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The Inbox detail of an AFK decision shows the decision itself, not the log of answers.
- Keywords: nest, inbox, afk, decision, context, doc
- Use when: changing AFK decision rows in core or Nest.
- Skip when: the work is about crow asks or mission questions.

# Problem
- An AFK row opens on a box titled "Answers from Nest" (owner, 2026-12-23).
- Cause 1: the row's `file` is `decisions-<date>.md`, the log core appends answers to. Nest `docsOf` lists every row `file` ending in `.md` as a document, and the reader draws it above the options. The context was loaded, as plain text.
- Cause 2: a row id ends in the place of the decision in the list, and an answer was matched by that id. A decision added above moved every number: an answered question came back as open, and a new question took the answer of another one.

# Scope
- In:
  - The detail of an AFK row, the optional `doc` field, the match of answers.
  - The afk skill and the core service runbook.
- Out:
  - Live files under `local/state/afk`. Answers of an older date.

# Acceptance criteria
- AC1: The detail of an AFK row shows the full question, its context as Markdown (lists and tables included), every option with its note, and the recommendation. It never shows the answers log.
- AC2: A decision can name a fuller document that opens from the detail, limited to files under the AFK dir. Old summaries still load.
- AC3: Answers are recorded in `decisions-<date>.md` in the same line format, and answered rows stay closed.
- AC4: A question already answered under another number, same project and same wording, does not come back as new.
- AC5: `skills/afk/SKILL.md` tells the driver to write each decision so it can be answered from the Inbox alone, and `runbooks/core-service.md` matches the new behaviour.

- AC6: An answer or a hide lands on the question the owner saw. When the list moved, core refuses it with 409, records nothing, and Nest reads the question again and says so.

# AC Traceability
- AC1 -> this item. Proof: `tools/nest/src/screens/Inbox.afk.test.tsx`; `tools/nest/scripts/inbox-afk-check.mjs` (laptop and phone).
- AC2 -> this item. Proof: `TestAfkDoc`; the document step of `inbox-afk-check.mjs`; the older `afk_test.go` summaries carry no `doc`.
- AC3 -> this item. Proof: `TestAfkAnswerWritesTheLine`, unchanged.
- AC4 -> this item. Proof: `TestAfkAnswerFollowsTheQuestion`.
- AC5 -> this item. Proof: the two files.
- AC6 -> this item. Proof: `TestAfkShiftBeforeTheClick`; `answer.test.ts` (the place taken by another decision); the list-moved steps of `inbox-afk-check.mjs`.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (none yet)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: The owner cannot answer an AFK decision from the Inbox.

# Notes
- Branch: `item-549-afk-detail`, not on main yet.
- Landing needs a core rebuild and restart, then a Nest build, in that order: the older core refuses the new `question` field.
- Run 2026-12-23, review fixes on the same branch:
  - Nest sends the question on screen with an answer and with Hide. Core compares it with the question the id holds now. Callers that send none (`crow inbox`, an open tab on the old build) work as before, without the check.
  - An open row reads its question again when the list moves, drops the option picked on the old question and shows a notice. The typed note stays with its question.
  - A question that holds `Note:` itself is written quoted, so it no longer closes a shorter question, nor the reverse.
  - A document link named `.md` that leads to another kind of file is refused.
  - The afk skill says that repeating a question on the same date needs a new wording, and that new questions go last.
  - The new tests fail on the commit before (e843a7b8) and pass here.

# Dependencies
- (none)
