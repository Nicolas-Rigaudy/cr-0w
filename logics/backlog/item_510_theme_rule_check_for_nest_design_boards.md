## item_510_theme_rule_check_for_nest_design_boards - Theme rule check for Nest design boards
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
- Summary: Extend the board audit script with the theme rules the owner keeps repeating.
- Keywords: nest, design, audit, theme, boards
- Use when: building or running the board check.
- Skip when: building the approved screen.

# Problem
- The board audit finds overlap and cut text but no theme fault, so boards with side lines, glow or wrong button shapes reached the owner.

# Scope
- In:
  - Extend `local/state/shots/item497/audit.js` or move it to a tracked place: side lines, glow, corner shapes, type scale, colours and fonts outside the design system, more than two visible buttons in a row.
  - Try it on rejected boards and on an approved one.
- Out:
  - Judging layout or hierarchy. Those stay in the checklist by eye.
  - Changing any Nest screen.

# Acceptance criteria
- AC1: The check reports a side line, a glow and a wrong corner on a rejected valve board.
- AC2: The approved Desk D4 board gives no false theme fault, or each one is listed as an exception.
- AC3: `runbooks/design-sessions.md` names the command.

# AC Traceability
- AC1 -> `tools/nest/scripts/board-check.mjs`. Proof: shown across two rejected boards, not on one. `valve-clean-3` reports three left borders and radius 6px, 50% and 999px corners. The V1-V4 valve parts report 11 glows (first run, not repeated).
- AC2 -> same script. Proof: two runs on 2026-12-22, on a redraw of D4 over today's fixture Desk.
  - The two parts D4 draws (`--root=.d3h,.d3a`, nothing masked): 0 faults and 6 text sizes (9.5, 10, 10.5, 11.5, 12.5 and 22px), listed in `tools/nest/fixtures/board-exceptions-desk-d4.json`.
  - The whole page (no `--root`): 0 faults, the same 6 exceptions, 31 lines counted as already live. None of the 31 is on an element D4 draws. They sit in the rest of the Desk, which the D4 picture keeps as it is:
    - BUTTONS (2): `home screen | fix timeout | Details` in the supervisor strip, `Pause | Wrap | Clear | Stop` in the session controls.
    - COLOUR (3): `#c7a2f9` and `#c6a0f6` on the owner's chat message, `#a6da95` on a `b` bullet.
    - CORNER (7): the logo cut, square filled segments (`Now`), radius 3px (`!231`), 7px (`Launch`), 8px (tool call box), 10px (chat message) and 50% (rail head).
    - TYPE (19): 11px (11 lines: scope chip, count chips, `Which kind when`, session list, supervisor strip, `Chat` segment, rail label), 11.5px (2: tool call box), 12.5px (3: chat table and bold text), 10.5px (2: chat author line, status dot), 22px (1: logo).
  - The run does not say these 31 are fine. They are faults of the live Desk, out of scope here.
- AC3 -> `runbooks/design-sessions.md`, section Theme check.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_091_nest_screen_redesign_pass_home_desk_projects_ops`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Every design session uses it.

# Notes
- Branch: `mission/night-510`, not merged yet.
- Plan: vault `CR-0W/Research/nest-queue-flow/sessions/PLAN.md`.

# Dependencies
- none
- 2026-12-22, night: on main `59c2461f`. AC1 is proven across two rejected boards; the owner is asked whether that is enough.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T17:00:57.931263+00:00 | cdx | 56e92b906b894d2ca254e208382e1eaa | night-510-fix | succeeded |  |  |
| 2026-12-22T16:45:20.468979+00:00 | cdx | 94098a1993a34560b9d72ef7b0d65aa6 | night-510 | succeeded |  |  |

