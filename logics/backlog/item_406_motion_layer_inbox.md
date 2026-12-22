## item_406_motion_layer_inbox - Motion layer on the Inbox screen
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Gate: owner
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 10:10:49

# AI Context
- Summary: Put the picked effects on the Inbox screen.
- Keywords: motion, layer, inbox, screen
- Use when: Inbox motion integration.
- Skip when: Other screens.

# Problem
- The owner answers asks in Inbox, on the laptop and the phone. C1 Beacon, C2 Ask frame and the reticle lock belong there.

# Scope
- In:
  - Map each picked effect to its real Inbox signal, mock first, then build. Phone layout included.
- Out:
  - Desk and other screens.

# Acceptance criteria
- AC1: Owner approves a mock before the build.
- AC2: Works on the phone, scroll audit passes, live on the tailnet.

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
- Dependencies: After item_405 is approved.
- Execution order: 402, 401, 403 (parallel), 404, 405, 406.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T18:59:03.054538+00:00 | cdx | adc37c6d46ac414baa1108b9313059aa | autopilot-item_406_motion_layer_inbox | succeeded |  |  |

# R1 landing 2026-12-16
- Skipped 2026-12-16: waits on item_405 (Desk motion layer), which the owner keeps In progress. The branch item-406-motion-inbox held no work and is deleted.
