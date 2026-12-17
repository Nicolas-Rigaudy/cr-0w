## item_463_inbox_ask_with_screenshots_takes_an_answer_and_comments - Inbox ask with screenshots takes an answer and comments
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0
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
- AC1 -> this slice.
- AC2 -> this slice.
- AC3 -> this slice.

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

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

