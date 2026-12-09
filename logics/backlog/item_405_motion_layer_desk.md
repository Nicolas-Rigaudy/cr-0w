## item_405_motion_layer_desk - Motion layer on the Desk screen
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 20%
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
- Build (step 2): branch `desk-live`, four commits (page entry, rows, detail and session card, header and rail). Not landed yet: the run could not fetch origin to rebase before the push to main.
- Frames: vault `CR-0W/Research/nest-motion/desk-live/built/` (`built-<theme>.png` sheets, script in `src/built.mjs`).
- TODOs left in code: pin 17 context bar waits on item_297 (`context_tokens`); pin 7 wire covers parent/child only until an interactions feed exists; pin 23 rail eyes on the selected row (RailHead has no look target); Settings has no calm-motion control (localStorage `nest.motion=calm`).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-09T09:39:37.633601+00:00 | cdx | 7bedf6683a10467c9586adb6e62c2372 | Desk live motion build (item_405) | succeeded |  |  |

# Notes 2026-12-09
- Desk live build v1 rejected and taken off main (kept on branch `desk-live-v1`). Restart under the motion design system (item_404): shared page motion first, then shared primitives, then Desk-specific effects one by one on a preview, live only after OK.
