## item_393_ask_viewer_rethink_compare_and_navigate_options_like_an_artifact_viewer - Ask viewer rethink: compare and navigate options like an artifact viewer
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: High
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Rethink the Nest ask screen as an artifact-style viewer shared by Inbox (things with a question or approval) and Reports (things with no question): good switching and comparing between options, good navigation inside images, the item_392 pick workflow, mockups first.
- Keywords: inbox, reports, ask viewer, artifact viewer, compare, zoom, pan, options, gundam dark
- Use when: designing the ask and report reading screen.
- Skip when: the pick send behaviour alone (item_392).

# Problem
- Owner 2026-12-08 on the item_374 boards: "this whole ux is not great still", "today it all feels a bit clunky".
- Example (owner, 2026-12-08): the Godot artifacts could have been presented in the Inbox with full reports and choices. Use them as a test case for the mockups.
- Wanted: "good ui ux for the user, good controls to switch between the options and compare them and navigate in the images". "In the end I want a bit in between inbox and reports, the interface in the Claude Code app of artefacts, so maybe look how that one is done. In Inbox is stuff with questions or to approve and in Reports is stuff with no questions."

# Scope
- In:
  - Study the Claude desktop app's artifact viewer (layout, list vs preview, version or option switching, zoom) and note what to borrow in the vault design notes.
  - One viewer shell for Inbox asks and Reports; Inbox adds the answer controls.
  - Option switching and comparing: prev/next, letter tabs, side-by-side compare of two options, at a glance list.
  - Image navigation: fit, 1:1, zoom and pan, inside the viewer without a modal hop.
  - Pick workflow from item_392 (select card, comment per option, global note, Approve and send).
  - Header from item_374 pick A (title and ⋯; project, time and pager on a quiet second line), without the ASK tag.
  - 2-3 mockup variants in Gundam dark on real screens, chat folded, sent as a crow ask (one board per option, `--other`). No build before the owner picks.
- Out:
  - Doc review comments (item_351) beyond matching the same answer bar.

# Acceptance criteria
- AC1: Vault design notes on the artifact viewer, with what each variant borrows.
- AC2: Each variant shows an approval ask, a board ask with 3-4 options, compare mode and a report, laptop and phone.
- AC3: Every shot has the chat folded and is zoom-checked for contrast.
- AC4: Owner picks before any build; the build is a follow-up item.

# AC Traceability
- Owner answer 2026-12-08 (AskUserQuestion, scope: rethink first) -> whole item.

# Decision framing
- Product framing: Needed (inbox vs reports split)
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_082_inbox_visual_pick_ux_refactor`
- Primary task(s): (none yet)
- Follow-up build: item_395_ask_viewer_build_report_and_questions_tabs_free_zoom_popup_arrow_keys
- Related: item_374 (header pick A folded in), item_392 (pick workflow), item_381 (current flow).

# Priority
- Priority: High
- Rationale: Every design pick and approval goes through this screen.

# Notes
- Read `local/prefs/design.md` first: chat folded in all shots, mockups in the theme the owner uses, nothing sends on its own.
- Mockup scripts must fold the chat (`tools/nest/scripts/shots.mjs` does by default).

# Outcome
- 2026-12-08: three variants posted as ask 20261208-153550-7b4204 (boards in vault item393/boards). Owner picked A, Viewer tabs, without a Compare tab, with free wheel zoom in the pop-up, arrow keys and no pick pill. Build goes to item_395.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

