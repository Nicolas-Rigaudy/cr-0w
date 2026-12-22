## item_503_desk_detail_header_with_project_planet_and_activity_strip - Desk detail header with project planet and activity strip
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 90%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Restyle the Desk session detail header: real ASCII project planet, title, state tag, meta line, and an activity strip in place of the facts row. Layout stays as today.
- Keywords: desk, detail, header, project, planet, activity, strip, nest
- Use when: building the approved Desk D4 board.
- Skip when: changing the Desk list, tabs or chat.

# Problem
- The Desk detail header is a plain title plus a key/value facts row. The owner approved D4: today's layout with the D3 header (ask 20261222-104730-340d51).

# Scope
- In:
  - `.mdet > h2`: project planet (hero `castPlanets`, Lab P1 "Project planet"), session title, state tag, meta line (project, kind, branch, path, started, duration, cost), last move on the right.
  - `dl.fx` becomes the activity strip: activity bars over the session, an ask marker in the need colour, a "now" tick, a context bar.
  - All themes keep working; gundam first.
- Out:
  - Desk list, tabs, chat, ask box, form. Layout unchanged.
  - Any glow or new decoration outside the board.

# Acceptance criteria
- AC1: The detail header matches the approved board `pages/boards/desk-D4-today-plus-header.png` (vault `CR-0W/Research/nest-queue-flow`), planet from the real hero renderer.
- AC2: The activity strip shows real session data: activity over time, ask moments, now, context use.
- AC3: Nothing else on the Desk changes; every fact of today's `dl.fx` is still visible.
- AC4: Built, pushed to main and verified live on the tailnet URL.

# AC Traceability
- AC1 -> header component. Proof: shot vs board.
- AC2 -> activity strip. Proof: fixture and live session render.
- AC3 -> Desk screen. Proof: before/after shots.
- AC4 -> live check. Proof: tailnet URL.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_091_nest_screen_redesign_pass_home_desk_projects_ops`
- Board: vault `CR-0W/Research/nest-queue-flow/pages/boards/desk-D4-today-plus-header.png`, notes in `pages/design-notes.md` (Desk D4 section).
- Mock injection: `local/state/shots/item497/pd3.js` (reference only, not to port as is).
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Approved design, part of the Nest redesign pass.

# Notes
- Read `local/owner-prefs.md` and `local/prefs/design.md` first. Keep approved elements (planets, holo table, droid).
- Built on branch `mission/item-503-desk-header`, not on main yet. AC1 to AC3 proven, shots in `local/state/afk/shots/item-503/` (`before/`, `after/`, `live/`). AC4 is open.
- The strip reads the ops lanes: `activity` (tokens per 10 minutes) and spans with `ask` (the session asked something). A session that only finished its turn gets no mark.
- crow-core must be rebuilt and restarted for the live strip. Asks logged before that carry no `ask` flag and get no mark.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T11:59:42.375217+00:00 | cdx | 892d171f09564123a4d515d805b9f7a3 | desk detail header | succeeded |  |  |

