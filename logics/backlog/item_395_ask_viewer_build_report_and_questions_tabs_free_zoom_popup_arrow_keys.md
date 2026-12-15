## item_395_ask_viewer_build_report_and_questions_tabs_free_zoom_popup_arrow_keys - Ask viewer build: Report and Questions tabs, free zoom pop-up, arrow keys
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 100%
> Confidence: 95%
> Progress: 100%
> Complexity: High
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Build the picked ask viewer layout (item_393 pick A, Viewer tabs) in Nest, shared by Inbox and Reports: Report and Questions tabs, one option big with a filmstrip, the big zoom pop-up with free wheel zoom, arrow keys to switch options.
- Keywords: inbox, reports, ask viewer, tabs, filmstrip, zoom pop-up, free zoom, arrow keys, gundam dark
- Use when: building the ask and report reading screen after the item_393 pick.
- Skip when: changing the pick send behaviour (item_392) or doc review comments (item_351).

# Problem
- Owner picked layout A on 2026-12-08 (ask 20261208-153550-7b4204) with changes: "clicking on the image should zoom in and open it in a big pop up like it does now. compare i don't think we need a dedicated tab. also kb arrows to switch between them fast. once in full screen pop up zoom shouldn't be fit or 1:1, should be scrollable zoom so i can go as low or high as i want".

# Scope
- In:
  - Viewer shell shared by Inbox and Reports; Inbox adds the answer bar (item_392 workflow: select a card, comment per option, general note, Approve and send).
  - Tabs: Report (the attached doc) and Questions (shown only when the ask has options). No Compare tab.
  - Questions: question chips when an ask has several, one option big on the stage, a filmstrip of the options under it, prev/next.
  - A click on the stage image opens the big zoom pop-up as today.
  - Pop-up zoom is free: mouse wheel and pinch zoom to any level around the cursor, drag to pan, a reset control. The Fit / 1:1 toggle goes.
  - Left/Right arrow keys switch options in the viewer and in the pop-up; Esc closes the pop-up. Owner-approved exception to the no-keybind rule; every action keeps its mouse control.
  - No "A picked" pill or button: the highlighted card, filmstrip thumb and tab carry the pick (owner 2026-12-08).
  - Header from item_374 pick A (title and ⋯; project, time and pager on a quiet second line, no ASK tag).
  - Reports page uses the same shell without the answer bar.
  - Phone: same tabs, stage and filmstrip stacked; the phone picks and approves like the laptop (owner 2026-12-08).
- Out:
  - Side-by-side compare (dropped by the owner).
  - Doc review comments (item_351) beyond sharing the answer bar.

# Acceptance criteria
- AC1: An ask with boards opens on Questions with one option big, a filmstrip and the answer bar; selecting, comments per option and Approve and send behave as in item_392.
- AC2: An ask with an attached report shows a Report tab; a report in Reports uses the same shell with no answer bar.
- AC3: A click on the stage image opens the pop-up; wheel zoom goes from well below fit to well above 1:1, drag pans, a reset returns to fit; no Fit / 1:1 buttons.
- AC4: Left/Right switch options in viewer and pop-up, ignored while typing in a comment field; Esc closes the pop-up.
- AC5: `npm run build`, audit:scroll and `node scripts/ask-boards-check.mjs` pass; shots on laptop and phone in Gundam dark with the chat folded, compared against `item393/boards/393-A.png` before saying done.
- AC6: Done means live: commit, push main, build, tailnet URL verified.

# AC Traceability
- Owner pick 2026-12-08, ask 20261208-153550-7b4204 (A plus notes) -> AC1-AC4.
- Nest done rule and design prefs -> AC5-AC6.

# Decision framing
- Product framing: Not needed (decided in item_393)
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_082_inbox_visual_pick_ux_refactor`
- Primary task(s): (none yet)
- Related: item_393 (design and pick), item_392 (pick workflow), item_374 (header), item_351 (doc review).

# Priority
- Priority: High
- Rationale: Every design pick and approval goes through this screen.

# Notes
- Approved source: vault `CR-0W/Research/nest-inbox/req082/item393/boards/393-A.png` and `design-notes.md` (Decided). Mockup markup in `item393/src/m393-mockups.mjs` (variant A) is a reference, not code to paste.
- Read `local/prefs/design.md` first. Build one screen at a time and show it against the board before the next (Questions laptop first).
- Current code: `tools/nest/src/screens/Inbox.tsx`, `InboxBoards.css`, `src/ui/boardPick.ts`, the zoom view (`.bz`, `imgv-*`).

# Outcome
- Built in fa76ce9 on main, pushed, `npm run build` done, tailnet serves the new bundle.
- AC1-AC6 met. tsc, vitest 656/656, audit:scroll and ask-boards-check (laptop and phone) pass.
- Five screens approved by the owner against 393-A (Questions, pop-up, Report, approval, phone). Shots in vault `item395/compare/`.
- Owner changes: the pop-up opens on the page, the button reads Approve.
- Plain doc approvals open in the viewer (Report and Files tabs, Request changes and Approve). An approval with a question and choices keeps the options view.
- Phone answers too (owner 2026-12-08: "I need to be able to answer my inbox questions from phone"): a frame tap picks, the comment, the note and a full-width Approve sit in the bar. ask-boards-check walks a phone pick to the decision.
- Live check: the live inbox has no open ask with images, so the pop-up was verified on the same bundle with fixtures.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Notes
- 2026-12-08: once the owner OKs the last screen, delete worktree cr-0w.wt/inbox-board-pick (old item_381 branch; that work is on main as cd1c1e6).
