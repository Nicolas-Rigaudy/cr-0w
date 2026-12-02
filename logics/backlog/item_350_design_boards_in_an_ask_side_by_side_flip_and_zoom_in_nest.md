## item_350_design_boards_in_an_ask_side_by_side_flip_and_zoom_in_nest - Design boards in an ask: side by side, flip and zoom in Nest
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Design boards in an ask: 2 to 6 images side by side with flip and zoom in Nest, replacing crow-compare.
- Keywords: inbox, ask, nest, owner answer
- Use when: Any visual choice (design, slides, renders).
- Skip when: Text-only choices.

# Problem
- Visual choices go through crow-compare in a browser tab and PNG files in the vault. The answer is typed back in the terminal.

# Scope
- In:
  - Image attachments on an ask render as columns with a flip (A/B) and zoom viewer, ported from crow-compare. Each image is an option card (349).
  - Zoom crops for detail, mouse first, scroll on overflow.
  - item_211's design concepts move onto this viewer.
- Out:
  - Generating images. Editing images.

# Acceptance criteria
- AC1: An ask with 4 boards shows them side by side on 1440x900 and stacked with flip on 368x812.
- AC2: Zoom reaches 1:1 pixels on a 2000px board.
- AC3: The pick and per-image notes reach the asker.
- AC4: Owner approved the mockup before the build.

# AC Traceability
- request-AC3 -> AC1, AC3
- request-AC6 -> AC4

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

