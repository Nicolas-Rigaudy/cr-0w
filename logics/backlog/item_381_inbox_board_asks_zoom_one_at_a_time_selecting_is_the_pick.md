## item_381_inbox_board_asks_zoom_one_at_a_time_selecting_is_the_pick - Inbox board asks: zoom one at a time, selecting a board is the pick
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85
> Confidence: 80
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Build the picked Inbox flow for board asks: click zooms, the zoom view shows one board at a time with letter tabs and arrows, and selecting a board is the pick (no Choose or Pick button), with a short undo before it sends.
- Keywords: inbox, crow ask, boards, lightbox, zoom, select, pick, undo, answered
- Use when: building req_082.
- Skip when: text asks, doc review (item_351), session prompts (item_358).

# Problem
- req_082: clicking a board flips instead of zooming, zoom cannot switch option, select-then-Pick is two steps, answered asks still show Pick.
- Owner pick 2026-12-07 (ask 20261207-141009-c7a85e): option A, one board at a time in zoom. Note: "no need for a choose or pick button, the selection is the pick".

# Decision
- Mockups: vault `Research/nest-inbox/req082/board-A.png` (approved, minus the Choose buttons). Generator `tools/nest/scripts/inbox-pick-mockups.mjs`.
- Selecting a board = picking it. Selection points: the letter tabs in the zoom view, the letter/label header of each stage card. Clicking the image itself only zooms.
- No Choose, Pick or Send buttons. A selection shows "Picked B · sends in 3 s · Undo"; selecting another board in that window swaps the pick and restarts the timer; Undo clears it.
- The note field stays; a note typed after the pick sends with it if typed inside the window, otherwise it sends as a follow-up note (check the ask API supports it; if not, the timer pauses while the note has focus).

# Scope
- In:
  - Split Stage and the board lightbox out of `Inbox.tsx` into their own file first.
  - Stage: 2 options side by side, 3-4 as a grid; the recommended board marked; click image = zoom.
  - Zoom view: one board, letter tabs A/B/..., on-screen prev/next arrows, Fit and 1:1 with drag, light/dark and scenario switch when the ask has them, label and description in the footer, selected letter marked.
  - Pick by selection with the 3 s undo window, as in Decision.
  - Answered view: decision banner (letter, label, time, note), chosen board marked, others dimmed, boards still zoomable, no pick controls; "Change answer" only while the asking session still waits.
  - Phone: read only (letter segment, tap to zoom, "Pick on the laptop" line).
  - Update `runbooks/ask-the-owner.md` (Visual choices) to the new flow.
- Out:
  - `crow ask` payload changes; text asks; doc review.

# Acceptance criteria
- AC1: Clicking a board image opens the zoom view on it; nothing flips on click.
- AC2: In the zoom view, tabs and arrows reach every option without closing it, and selecting a tab picks that option.
- AC3: A click on a card selects it and a click on another card swaps the pick. Each board takes its own comment. Only Approve and send sends the answer (approved design, item_392, replaces the 3 s undo).
- AC4: An answered ask shows the decision banner and no pick controls, also after a reload.
- AC5: Two-option asks show both boards at once on a 1440 px laptop.
- AC6: Mouse only end to end, overflow scrolls (audit:scroll), phone view is read only.
- AC7: Vitest covers select, swap, undo, send after the window, answered view; a playwright walk on fixtures passes.

# AC Traceability
- request-AC1 -> AC1. request-AC2 -> AC2. request-AC3 -> AC3. request-AC4 -> AC4. request-AC5 -> AC5. request-AC6 -> AC6. request-AC7 -> Decision (owner pick).

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_082_inbox_visual_pick_ux_refactor`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Every design pick goes through this screen; after req_083 item_377 if both wait.

# Notes
- Build from the approved board only (design source of truth). Show the built screen against board-A before calling it done.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-07T19:16:55.197412+00:00 | cdx | 1de35262dc9b43cf98a37ef66de4cf06 | Inbox board asks: selecting is the pick (item_381) | succeeded |  |  |

# Audit 2026-12-08
- Closed: shipped and in use. Evidence: cd1c1e6 (main, 2026-12-08) Inbox board asks: tools/nest/src/screens/InboxBoards.tsx, Inbox.boards.test.tsx; a346406 (branch inbox-board-pick) closes item+req_082 and updates runbooks/ask-the-owner.md. Gaps noted: doc still Ready on main; close commit a346406 not merged to main (lives on worktree branch inbox-board-pick); ACs not individually re-verified

# Audit 2026-12-08 (reopened)
- Closed by mistake in the audit. A first build sits unmerged on branch `inbox-board-pick` (2026-12-07). A second build landed on main (cd1c1e6) and a live hub session is still reworking it after owner feedback. That session closes it.

# Close 2026-12-16 (R1 landing)
- Owner OK 2026-12-16 (ask 20261216-091325-573259): close on the build on main, AC rewritten to the approved design.
- Built on main: cd1c1e6 (InboxBoards.tsx), then item_392 (card select, comment per board, Approve and send) and item_393. `runbooks/ask-the-owner.md` describes the flow.
- The first build on branch `inbox-board-pick` was never merged and is deleted.
