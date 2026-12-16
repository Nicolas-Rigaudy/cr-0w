## req_082_inbox_visual_pick_ux_refactor - Inbox visual picks: zoom, compare and pick in one place
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90
> Confidence: 85
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.

# AI Context
- Summary: Rework how a crow ask with option boards is viewed and answered in the Nest Inbox, so zooming, comparing and picking feel like one flow.
- Keywords: inbox, crow ask, boards, lightbox, zoom, compare, pick, answered state
- Use when: changing Inbox.tsx Stage, ImageViewer, the pick buttons or the answered view of a board ask.
- Skip when: text-only asks, doc reviews, session prompts.

# Needs
Owner feedback 2026-12-07, after picking the item_222 fold layout (ask 20261207-131443-b924c5):
- Clicking the board image flips to the next option. It should zoom.
- In the zoom view there is no way to go to the other option.
- The Pick button makes no sense once an option is chosen (and still shows after the ask is answered).
- Overall: annoying to use; wants a full UX refactor, researched first.

# Current behaviour (Inbox.tsx, `Stage` ~l.807, pick row ~l.413)
- `.shot` button: click = `flip` (next option), hint "Click flips".
- Zoom is a separate "Zoom image" button that opens `ImageViewer` on one image only: no prev/next, no letter switch, no pick.
- Thumbs (radiogroup) select an option, then a separate "Pick X" button sends it: two steps, and the selection itself reads as the pick.
- After answering, the row reopens with the same controls; the chosen option is not shown as the decision.

# Research: patterns that fit
- Design review tools (Figma prototype compare, Linear/Notion image lightboxes, GitHub image diff): click opens a lightbox, arrows or keys move between images, the decision lives in the lightbox.
- Side-by-side compare for 2 options (most asks have 2): both visible at once, each with its own "Choose" action; zoom keeps the pair in sync (same crop/scroll).
- One action per option ("Choose A") instead of select-then-confirm; undo through a short "Picked A · Undo" state instead of a confirm step.
- Answered asks show the decision first (picked option big, others dimmed, when and note), read only, with "Change answer" only while the asking session still waits.
- Owner prefs: mouse first, no keybinds required (arrows optional), everything that overflows scrolls (nest-mouse-first-scroll); visual picks happen on the laptop.

# Proposed shape (to mock as boards before building)
- Stage: options side by side when 2 (grid when 3-4); click an image = open the lightbox on it.
- Lightbox: full-size image, letter tabs A/B/... and prev/next arrows on screen, light/dark and scenario switch, "Choose X" in the lightbox footer.
- One "Choose X" per option card; the note field stays; the chosen card shows "Picked" with Undo for a few seconds, then sends.
- Answered view: decision banner (picked letter, label, time, note), boards stay viewable, no Pick buttons.

# Decision
- 2026-12-07, ask 20261207-141009-c7a85e: option A, zoom shows one board at a time with letter tabs and arrows. Owner note: no Choose or Pick button, the selection is the pick. Boards: vault `Research/nest-inbox/req082/`.

# Acceptance criteria
- AC1: Clicking a board image zooms it; nothing flips on click.
- AC2: From the zoom view the owner can switch to any other option and its scenario, and choose it, without closing the view.
- AC3: Selecting an option is the pick (no Choose or Pick button); a short undo window replaces the confirm step.
- AC4: An answered ask shows the decision and no pick controls; reopening it never offers Pick again.
- AC5: Two-option asks show both boards at once on the laptop.
- AC6: Mouse only works end to end; overflow scrolls; phone keeps a usable read-only view.
- AC7: Mockups of the new flow picked by the owner before the build (boards in the Inbox).

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Scope
- In: Inbox Stage, ImageViewer for boards, pick row, answered view of board asks; `crow ask` payload unchanged.
- Out: text-only asks, doc review (item_351), session prompts (item_358), phone picking.
- Risk: Inbox.tsx is 1177 lines; split Stage/lightbox into their own file first.

# Companion docs
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- `tools/nest/src/screens/Inbox.tsx`
- `tools/nest/src/screens/Inbox.boards.test.tsx`
- `tools/nest/src/ui/ImageViewer.tsx`

# Backlog
- `item_381_inbox_board_asks_zoom_one_at_a_time_selecting_is_the_pick`
- `item_392_board_ask_pick_select_a_card_comment_per_option_approve_and_send`
- `item_393_ask_viewer_rethink_compare_and_navigate_options_like_an_artifact_viewer`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Audit 2026-12-08 (reopened)
- Closed by mistake in the audit. A first build sits unmerged on branch `inbox-board-pick` (2026-12-07). A second build landed on main (cd1c1e6) and a live hub session is still reworking it after owner feedback. That session closes it.

# Close 2026-12-16 (R1 landing)
- AC3 was met by item_392: a card click selects, Approve and send sends (owner OK, ask 20261216-091325-573259).
