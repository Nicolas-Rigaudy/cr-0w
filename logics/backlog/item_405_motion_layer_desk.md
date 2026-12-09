## item_405_motion_layer_desk - Motion layer on the Desk screen
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Put the picked effects on the Desk screen.
- Keywords: motion, layer, desk, screen
- Use when: Desk motion integration.
- Skip when: Other screens.

# Problem
- The owner lives in Desk. Picked effects (B1, B2, E1-E3, F1, G1-G2, H1-H2, work scenes) belong on its session cards.

# Scope
- In:
  - Map each picked effect to its real Desk signal, mock the screen first, then build.
  - Motion level **live** (ask 20261209-003826-325b02). The Lab page mock is not Desk (owner: "random boxes put together"): read `tools/nest/src/screens/Desk*.tsx`, keep its layout and components, add motion only.
  - Step 1 is an annotated 2D sketch (real Desk screenshot + pins: effect -> block -> signal), posted as a crow ask. Build only after the OK.
- Out:
  - Inbox and other screens.

# Acceptance criteria
- AC1: Owner approves a mock against the board before the build.
- AC2: Effects run on live data, scroll audit passes, live on the tailnet.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.
- request-AC2 -> This backlog slice. Proof: promotable backlog item.
- request-AC3 -> This backlog slice. Proof: delivery chain includes a task-ready backlog item.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_036_fun_layer_for_crow
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Dependencies: After items 401, 402 and 404. One screen at a time: Inbox waits for the owner's OK on Desk.
- Execution order: 402, 401, 403 (parallel), 404, 405, 406.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

