## item_374_declutter_the_inbox_ask_header_and_answer_bar - Declutter the Inbox ask header and answer bar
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
- Summary: Make the Inbox ask detail calmer: a lighter header and a simpler answer bar.
- Keywords: declutter, inbox, ask, header, answer, bar
- Use when: restyling the Inbox ask detail header or the answer area under a board or doc.
- Skip when: list rows and the board stage (owner did not flag them).

# Problem
- Owner 04/12: the Inbox interface is a bit cluttered. Picked the ask detail header (title line, meta line, tags, ‹ › ⋯) and the answer bar (note box, Review answer, Send).
- item_351 (doc comments) adds Approve / Ask for changes / Reject to the same bar: its answer bar should follow this item's look.

# Scope
- In:
  - Mockups first: 2-3 options as crow ask boards, laptop and phone, from the gundam design system.
  - Build the picked option on the Inbox ask detail header and answer bar, every theme.
- Out:
  - list rows, kind chips, board stage.
  - new answer kinds.

# Acceptance criteria
- AC1: The owner picked one option from the boards before any build.
- AC2: The header shows fewer elements on one line; nothing the owner uses disappears (moved into ⋯ at most).
- AC3: The answer bar shows one primary action; the note box stays reachable.
- AC4: ask-boards-check and inbox checks pass; screenshots reviewed zoomed in.

# AC Traceability
- AC1 -> this item. Proof: pending build.
- AC2 -> this item. Proof: pending build.
- AC3 -> this item. Proof: pending build.
- AC4 -> this item. Proof: pending build.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Owner feedback 04/12 via Nest.

# Mockups 2026-12-08
- Three variants on real Gundam dark shots (approval, doc and board ask, laptop and phone, today on each board): vault `Research/nest-inbox/req082/build/item374/item374-{A,B,C}.png`.
- A Quiet header: title and ⋯ on top, ASK · project · time with the pager on a second line, note + Ask for changes + Approve on one row.
- B Eyebrow + docked bar (recommended): small line above the title with ASK, project, pager and ⋯; full-width title; sticky answer bar.
- C Composer: title alone, note box with pager, ⋯ and actions under it.
- All three drop the meta "ask" repeat and the Context block that repeats the title; phone buttons are 44 px.
- Sent as crow ask `20261208-150228-fed483` (Other = none of these). Mockup scripts are scratch only: rebuild from the picked board.
- Owner picked A (2026-12-08) with notes: drop the ASK tag from the header, the boards wrongly showed the chat open, and the whole ask UX still feels clunky. Owner then chose a rethink before any build: the A header moves into item_393. No build under this item.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

