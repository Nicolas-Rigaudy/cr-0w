## item_510_theme_rule_check_for_nest_design_boards - Theme rule check for Nest design boards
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
- AC1 -> audit script. Proof: output on the valve board.
- AC2 -> audit script. Proof: output on the D4 board.
- AC3 -> runbook. Proof: the command line.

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
- Plan: vault `CR-0W/Research/nest-queue-flow/sessions/PLAN.md`.

# Dependencies
- none

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

