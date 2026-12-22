## item_465_ops_one_layout_in_every_theme_and_a_clearer_page - Ops one layout in every theme and a clearer page
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Gate: owner
> Understanding: 90%
> Confidence: 85%
> Progress: 0
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 10:10:50

# AI Context
- Summary: Ops gets one layout in every theme (cyber and modern stack timeline over info, gundam puts them side by side) and a general clarity pass.
- Keywords: ops, layout, theme, clearer, page
- Use when: reworking the Ops page layout or its clarity.
- Skip when: the blank page bug (item_464).

# Problem
- Ops layout differs by theme: cyber and modern put the timeline on top and the info below, gundam puts pipeline and info side by side. The page is also hard to read in general.

# Scope
- In:
  - 2 or 3 real-data mock options per local/prefs/design.md, sent to the Inbox as a board pick.
  - Build the picked layout in every theme, each keeping its own identity.
- Out:
  - New data from core.

# Acceptance criteria
- AC1: The owner picks one option in the Inbox.
- AC2: Ops uses that layout in every theme on laptop and phone.
- AC3: vitest and audit:scroll pass; shots every theme.

# AC Traceability
- AC1 -> this slice.
- AC2 -> this slice.
- AC3 -> this slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Owner ask, Ops is a daily screen (road_003 R2a).

# Notes
- Asked by the owner on 2026-12-17 through the hub.
- 2026-12-17: layout pick posted to the Inbox (ask 20261217-100200-a70ed5), three boards on the live gundam page: A side by side (today), B stacked, C timeline and rail (recommended: everything on one laptop screen). The clarity pass follows the pick. Mock script: CSS grid over `.og-lp`, no DOM moves (they break React).

- 2026-12-17: the owner rejected boards A/B/C: no consistent UX or proper UI was proposed. Redo:
  1. Identify what is wrong first, written down with crops (e.g. side by side makes the timeline read crammed).
  2. Then design consistent proposals that fix those problems, each with its research context and why it could be good, and one recommendation.
  3. Post the new ask only once item_469 (Inbox presentation standard) has landed, and follow it.
- 2026-12-17: the Ops crash ("date value is not finite") was fixed under item_464 before this pass.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
