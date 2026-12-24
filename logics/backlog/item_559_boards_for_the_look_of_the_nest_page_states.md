## item_559_boards_for_the_look_of_the_nest_page_states - Boards for the look of the Nest page states
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Gate: owner
> Understanding: 90%
> Confidence: 80%
> Progress: 0%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: One Inbox ask with three board options for stale panes, ended chats, queued messages, gone items, ended asks and the other text offer.
- Keywords: nest, boards, design, page states, pick, stale, session ended
- Use when: preparing or answering the board ask for the page states
- Skip when: the look of action buttons (board step of the action states plan)

# Problem
- The page states of the plan have no approved look.

# Scope
- In:
  - One Inbox ask with three options and a recommendation. Gundam dark at real size, modern and cyber below it.
  - Each board shows a stale pane, an ended chat, a queued message, a detail whose item has gone, an ask marked "session ended" with its two buttons, and a box offering "Use the other text".
  - Existing shapes, fonts and colours stay. The look follows the pick for the buttons.
- Out:
  - Any build or code change.
  - The look of the action buttons: it is picked first, in the board step of the action states plan.

# Acceptance criteria
- AC1: `scripts/board-check.mjs` passes on each board.
- AC2: The pick is written on the items of S2, S3, S4, S5 and S6b: `item_561_asks_follow_the_session_that_asked`, `item_563_messages_and_chats_tell_the_truth`, `item_564_nest_panes_say_how_fresh_they_are`, `item_565_open_things_follow_their_item`, `item_562_every_nest_text_box_uses_the_shared_drafts`.

# AC Traceability
- request-AC5 -> This backlog slice. Proof: its acceptance criteria and transition tests.
- AC1 -> This item. Proof: to be recorded at build.
- AC2 -> This item. Proof: to be recorded at build.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_095_nest_shows_the_true_state_of_everything`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Three slices wait for this pick.

# Notes
- Source: vault `CR-0W/Research/2026-12-24 Nest state machines plan.md`, approved by the owner on 2026-12-24. Read sections 2 and 5 before building.
- Execution order: step 5, beside steps 6 to 8 (section 4 of the plan).
- The gate stays: the owner makes the pick. Autopilot must not start it.

# Dependencies
- The pick of the board step of the action states plan (look of the buttons): approved, not filed in Logics yet. Open.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
