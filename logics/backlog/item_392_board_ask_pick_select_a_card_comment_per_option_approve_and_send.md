## item_392_board_ask_pick_select_a_card_comment_per_option_approve_and_send - Board ask pick: select a card, comment per option, approve and send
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
- Summary: Replace the item_381 auto-send with the owner's pick workflow: select a card to pick it, write a comment on any option, write a global note, then Approve and send.
- Keywords: inbox, crow ask, boards, pick, comment per option, approve, send, no auto-send
- Use when: fixing how a board ask is answered in Nest.
- Skip when: the viewer layout and navigation (item_393), doc review asks (item_351).

# Problem
- item_381 sends the pick 3 s after a card is selected. The owner never asked for that (ask 20261208-150228-fed483, 2026-12-08: "why does it auto send never asked for that").
- Per-option comments disappeared in item_381 ("why can't i do comments per pick anymore").
- The owner's earlier "no Choose/Pick button" meant removing the middle step (click A, click Pick A, click Approve), not sending on select.
- Owner's workflow, verbatim: "pick an option by selecting its card. write any comment pertaining to that option. write a global comment if i want then approve and send".

# Scope
- In:
  - Selecting a card (or its zoom tab) marks it picked; selecting another swaps it. Nothing sends.
  - A comment field per option, on the card and in the zoom view, for picked and unpicked options. Answer carries them in `pick_notes` (unpicked ones as `<letter> <label>: <note>` in the note, as before).
  - The global note, then one Approve and send button. Disabled until a card (or Other with text) is picked.
  - Remove the window, Undo, hold and progress bar from `src/ui/boardPick.ts` and InboxBoards; update tests and `scripts/ask-boards-check.mjs`.
  - Runbook `runbooks/ask-the-owner.md` Visual choices updated.
- Out:
  - Layout, compare and image navigation (item_393).

# Acceptance criteria
- AC1: Selecting a card never sends; only Approve and send does.
- AC2: Each option takes its own comment in the card and in zoom; the stored answer keeps them per option.
- AC3: The global note goes with the answer.
- AC4: Vitest and the boards check cover select, swap, per-option comments and send; audit:scroll passes.
- AC5: Live on the tailnet, verified on laptop and phone, chat folded in every shot.

# AC Traceability
- req_082 AC3 (selecting is the pick) -> AC1, reread per the owner's 2026-12-08 clarification.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed
- Landed in c218ec1, deployed (index-C0Q6pAz0.js). vitest 656/656, tsc, audit:scroll, ask-boards-check all pass. First live ask: the item_393 mockups.

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_082_inbox_visual_pick_ux_refactor`
- Primary task(s): (none yet)
- Related: item_381 (shipped flow being corrected), item_393 (viewer rethink).

# Priority
- Priority: High
- Rationale: The live flow sends answers the owner did not mean to send yet. Small slice; can build in today's look before item_393 lands, or fold into it if item_393 builds first.

# Notes
- Owner prefs added 2026-12-08 in `local/prefs/design.md`: nothing sends on its own; comments per board.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
