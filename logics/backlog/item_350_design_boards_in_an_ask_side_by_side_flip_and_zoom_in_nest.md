## item_350_design_boards_in_an_ask_side_by_side_flip_and_zoom_in_nest - Design boards in an ask: side by side, flip and zoom in Nest
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 95%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Owner: crow
> Indicators reviewed: 2026-12-04 14:15:33

# AI Context
- Summary: Design boards in an ask: 2 to 6 images side by side with flip and zoom in Nest, replacing crow-compare.
- Keywords: inbox, ask, nest, owner answer
- Use when: Any visual choice (design, slides, renders).
- Skip when: Text-only choices.

# Problem
- Visual choices go through crow-compare in a browser tab and PNG files in the vault. The answer is typed back in the terminal.

# Scope
- In:
  - Image attachments on an ask render on the approved Inbox stage (gundam board inbox-laptop / inbox-phone-detail, built as item_211's flip stage): one image at a time, a thumb column to change the shown image, tap or click flips, an A-D segment on the phone. Each image is an option card (349).
  - Zoom crops for detail, mouse first, scroll on overflow.
  - item_211's design concepts move onto this viewer.
- Out:
  - Generating images. Editing images.

# Acceptance criteria
- AC1: An ask with 4 boards shows one board on the stage with a thumb column of all 4 on 1440x900, and one board with flip and a letter segment on 368x812.
- AC2: Zoom reaches 1:1 pixels on a 2000px board.
- AC3: The pick and per-image notes reach the asker.
- AC4: Owner approved the mockup before the build (the approved Inbox board; owner confirmed 2026-12-04).

# AC Traceability
- request-AC3 -> AC1, AC3
- request-AC6 -> AC4
- AC1 -> Proof: 3f146aa; `scripts/ask-boards-check.mjs` opens the fixture ask `ask/20261204-home-hero` at 1440x900 (stage + 4 thumbs) and 368x812 (stage + A-D segment, tap flips), gundam dark and light, 20/20 pass; `Inbox.boards.test.tsx` renders the stage in gundam and catppuccin; shots in vault CR-0W/Research/inbox-boards/build.
- AC2 -> Proof: 3f146aa; the same walk reads naturalWidth 2000 shown at 2000px after Zoom 1:1, and a mouse drag pans 300px.
- AC3 -> Proof: 3f146aa; the walk picks B with a note and notes unpicked D, Review answer lists both, Send answers the ask and the row leaves; `askCards.test.ts` checks the unpicked note joins the general note.
- AC4 -> Proof: the owner confirmed the approved Inbox stage on 2026-12-04 before the build.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Request: `req_077_sessions_ask_the_owner_through_the_nest_inbox`
- Depends on: item_348, item_349
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: owner asked 2026-12-02 to move reviews and choices into Nest soon.

# Notes
- Planned in the hub session 2026-12-02.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
