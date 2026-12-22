## item_547_build_the_valve_switch_on_projects_and_ops - Build the valve switch on Projects and Ops
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Build the picked valve switch, option A in one line, on Projects and on the Ops belt. It opens or shuts autopilot for one project.
- Keywords: nest, valve, autopilot, switch, timer
- Use when: item_512 is closed, with the timer list and the open timed valve drawn and approved.
- Skip when: drawing a design board.

# Problem
- The owner picked how the valve looks. Nothing in Nest shows it yet.

# Scope
- In:
  - The valve of board A: label, switch, state word and counter in one row, 298px wide.
  - The same component on Projects and on the Ops belt.
  - A timer per project in core. item_445 does not have it.
- Out:
  - Turning a valve on for a real project (item_533).
  - The pages around it (items 513 and 517).

# Acceptance criteria
- AC1: The valve matches the approved board at real size in a 52px row (screenshot).
- AC2: A click on the switch opens or shuts autopilot for that project only (test).
- AC3: A timer changes the state at its time and survives a core restart (test).
- AC4: The theme check passes on both pages.

# AC Traceability
- AC1 -> this item. Proof: screenshot beside the board.
- AC2 -> this item. Proof: test.
- AC3 -> this item. Proof: test.
- AC4 -> this item. Proof: check output.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_091_nest_screen_redesign_pass_home_desk_projects_ops`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: The projects page and the Ops belt both use it.

# Notes
- Board: vault `CR-0W/Research/nest-queue-flow/pages/boards/night-512/valve-A.png`. Picked by the owner on 2026-12-22 (ask 20261222-172013-f26815).
- Not drawn yet: the timer list, an open valve with a timer. Board A does not say what the counter counts to.

# Dependencies
- `item_512_design_session_2_valve_switch`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

