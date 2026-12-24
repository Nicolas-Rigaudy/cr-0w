## item_565_open_things_follow_their_item - Open things follow their item
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 90%
> Confidence: 75%
> Progress: 0%
> Complexity: High
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A pick, sheet or link stays on its item and says what happened when the item leaves.
- Keywords: nest, sheet, pick, detail, outcome, gone, ops job
- Use when: a detail or sheet jumps to another item, or acts on one that ended
- Skip when: which confirms stay and their look (item_418)

# Problem
- Inbox: An open confirm sheet does not follow its item. A link to a finished item explains nothing.
- Desk, MRs, Reports: When the picked item leaves, another one takes its place with no word.
- MRs: An edited finding is lost on changing MR. The progress of a sent batch is lost on leaving.
- Ops: A job that started or changed elsewhere can still be saved over.

# Scope
- In:
  - A pick stays on its item. When the item leaves, the pane keeps its last content, says what happened and offers Next.
  - After your own answer the Inbox moves to the next row, as today. When the item was settled elsewhere, it says so first.
  - An open sheet follows its item. Its text stays in the shared draft, and OK is off with the reason.
  - A link to a finished item opens its outcome from Done today.
  - The review batch and the action log live outside the page and are there on return.
  - A meeting shows the prep session that was opened for it.
- Out:
  - Which confirm sheets stay, and their look: the compact confirm sheet has its own item. Whichever lands second adapts to the other.

# Acceptance criteria
- AC1: No action can reach an item other than the one shown.
- AC2: An item that leaves Desk, MRs or Reports never causes a silent jump.
- AC3: Saving an Ops job that started or changed elsewhere is refused, with the text kept.

# Transitions to test
One test per transition. Go tests cover core, component tests cover Nest.

| Transition | Test |
|---|---|
| following to changed | The item changes under an open sheet and under a pick, on each screen |
| changed to following | The new content is accepted, OK is live again |
| following or changed to gone | Answered elsewhere, merged, closed or finished. The actions are off |
| gone to following | Next picks a new item. No pick happens without a tap |
| open ask to session ended | The open detail gets the mark and the two buttons. The typed answer stays |
| link to an ended item | The outcome opens |
| page left and reopened | The batch progress and the action log are still there |

# AC Traceability
- request-AC1 -> This backlog slice. Proof: its acceptance criteria and transition tests.
- AC1 -> This item. Proof: to be recorded at build.
- AC2 -> This item. Proof: to be recorded at build.
- AC3 -> This item. Proof: to be recorded at build.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_095_nest_shows_the_true_state_of_everything`
- Related: `item_418_confirm_sheet_rework_compact_confirm_instead_of_the_big_side_panel`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: A silent jump can send an action to the wrong item.

# Notes
- Source: vault `CR-0W/Research/2026-12-24 Nest state machines plan.md`, approved by the owner on 2026-12-24. Read sections 2 and 5 before building.
- Execution order: step 16, beside step 17 (section 4 of the plan).
- Files: `Sheet.tsx`, the picks on Desk, Inbox, MRs, Agenda and Reports, links with an item in the address, the Ops job editor. The compact confirm sheet has its own item (item_418), and whichever lands second adapts to the other.

# Dependencies
- `item_561_asks_follow_the_session_that_asked`: S2, not built yet.
- `item_564_nest_panes_say_how_fresh_they_are`: S4, not built yet.
- `item_562_every_nest_text_box_uses_the_shared_drafts`: S6b, not built yet.
- `item_559_boards_for_the_look_of_the_nest_page_states`: board pick of the owner, open.
- Slice A4 of the action states plan (one action layer in Nest): approved, not filed in Logics yet. Open.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
