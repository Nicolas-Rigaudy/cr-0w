## item_463_inbox_ask_with_screenshots_takes_an_answer_and_comments - Inbox ask with screenshots takes an answer and comments
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: An Inbox ask with screenshots renders as a board pick ("click a frame to pick it") with no way to answer or comment.
- Keywords: inbox, ask, screenshots, takes, answer, comments
- Use when: fixing how the Inbox renders an ask that carries images but is not a pick.
- Skip when: the prompt is a live session permission prompt (item_462).

# Problem
- An Inbox ask that carries screenshots shows as a board pick with "click a frame to pick it". It gives no text answer and no comment, so the owner cannot reply to it.

# Scope
- In:
  - Tell a pick (board options) from an ask that only attaches images.
  - An ask with images shows them and keeps the text answer and comment field.
  - A real board pick keeps its comment field too.
- Out:
  - New ask kinds in `crow ask post`.

# Acceptance criteria
- AC1: An ask with screenshots and no options shows the images and a text answer box.
- AC2: A board pick also takes a comment with the pick.
- AC3: vitest tests; shots laptop and phone.

# AC Traceability
- AC1 -> `isAskFigures` in tools/nest/src/data/inbox.ts; Inbox.tsx `shots` mode shows Figures, a "Your answer" box and an Answer button disabled until text is typed. Covered by Inbox.screens.test.tsx (gundam and modern, 1440 and 390).
- AC2 -> board asks keep the board stage and the per-board comment field; asserted in Inbox.screens.test.tsx.
- AC3 -> vitest 103 files, 819 tests pass. Laptop and phone shots of the shots mode checked in gundam dark.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Bug the owner hit in Nest (road_003 R2a, logged 2026-12-17).

# Notes
- Reported by the owner on 2026-12-17 through the hub.
- Root cause: any ask with two or more images and no options rendered as a board pick.
- Pick: an ask whose question loaded with no option is a screenshot ask. Until the question loads, or when the load fails, an ask with images keeps the board stage. A first visit may show the board stage for one paint before Figures.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

