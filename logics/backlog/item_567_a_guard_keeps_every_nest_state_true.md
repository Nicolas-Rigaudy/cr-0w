## item_567_a_guard_keeps_every_nest_state_true - A guard keeps every Nest state true
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 90%
> Confidence: 75%
> Progress: 0%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A walk and a lint rule fail when a Nest state loses its text or a new box, pick or pane skips the shared parts.
- Keywords: nest, guard, lint, walk, states, documentation
- Use when: checking or documenting the states of Nest
- Skip when: building one of the states

# Problem
- Nothing stops a later change from bringing a false state back.

# Scope
- In:
  - A walk at laptop and phone width puts each thing of section 2 in every state and compares it with the expected text.
  - A lint rule refuses a text box outside the draft store, a pick that falls back to another row, and a pane without the shared component. Search and filter fields are on a short named list.
  - One page documents the states and how to add a new thing.
- Out:
  - The check of slice A9 itself: this slice extends it.

# Acceptance criteria
- AC1: The walk runs with the normal Nest checks and passes on main.
- AC2: The lint runs with the normal Nest checks and passes on main.

# Transitions to test
One test per transition. Go tests cover core, component tests cover Nest.

| Transition | Test |
|---|---|
| any transition of section 2 | The walk fails when a sample state is missing its text |
| an end state, then an old read | The item stays ended, for each kind of thing |
| lint | It fails on one bad sample per rule |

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
- Priority: Medium
- Rationale: It protects the other slices once they are on main.

# Notes
- Source: vault `CR-0W/Research/2026-12-24 Nest state machines plan.md`, approved by the owner on 2026-12-24. Read sections 2 and 5 before building.
- Execution order: step 18, last (section 4 of the plan).
- Files: the check of A9, extended, and `tools/nest/README.md`.

# Dependencies
- Slice A9 of the action states plan (guard), and A1 to A8 before it: approved, not filed in Logics yet. Open.
- `item_557_an_answered_question_stays_answered`: not built yet.
- `item_561_asks_follow_the_session_that_asked`: not built yet.
- `item_563_messages_and_chats_tell_the_truth`: not built yet.
- `item_564_nest_panes_say_how_fresh_they_are`: not built yet.
- `item_565_open_things_follow_their_item`: not built yet.
- `item_560_core_stores_the_drafts`: not built yet.
- `item_562_every_nest_text_box_uses_the_shared_drafts`: not built yet.
- `item_566_phone_notifications_settle_with_their_item`: not built yet.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
