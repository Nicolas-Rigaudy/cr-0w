## item_510_theme_rule_check_for_nest_design_boards - Theme rule check for Nest design boards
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
- AC1 -> `tools/nest/scripts/board-check.mjs`. Proof: `valve-clean-3` reports three left borders and radius 6px and pill corners. The V1-V4 valve parts report 11 glows.
- AC2 -> same script. Proof: D4 reports 0 faults and 6 text sizes, listed in `tools/nest/fixtures/board-exceptions-desk-d4.json`.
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

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T16:45:20.468979+00:00 | cdx | 94098a1993a34560b9d72ef7b0d65aa6 | night-510 | succeeded |  |  |

