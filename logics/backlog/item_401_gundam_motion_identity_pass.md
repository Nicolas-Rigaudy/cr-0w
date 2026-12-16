## item_401_gundam_motion_identity_pass - Gundam motion identity pass across the picked effects
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 60%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Give gundam its own motion identity on every picked Lab effect: drafting machine, servo, fixed cells.
- Keywords: gundam, motion, identity, pass, across, picked, effects
- Use when: Reworking gundam visuals in tools/nest/src/motion.
- Skip when: Cyber or modern only changes.

# Problem
- Gundam read as laggy and stepped. Owner (2026-12-08): not only smoother, a better identity; filled boxes that change size look ugly. Workspace group W and the E/B gauges already follow the new rules; the other picked effects do not yet.

# Scope
- In:
  - Apply the rules in vault Research/nest-motion/Workspace motion.md to A1-A6, A8, P1-P3, C1-C2, D1, F1-F2, G1-G2, H1-H2 in gundam.
  - Rules: construction lines first, outline plotted width then height, travel x then y, SERVO easing, no steps() for travel, a filled box never changes size (fixed cells or lamps).
- Out:
  - Cyber and modern looks.
  - New effects.

# Acceptance criteria
- AC1: No gundam rule in motion.css or scenes.ts uses steps() for travel.
- AC2: No gundam fill animates width, height or scale; gauges are fixed cells.
- AC3: Lab shots of every picked effect in gundam reviewed by the owner in an Inbox ask.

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
- 2026-12-09 overnight: gundam language applied to every reworked effect (servo, x then y, construction lines, fixed cells and lamps, part codes). CSS audit: lock brackets on the servo, dead fill rule removed, steps() only for alarm blinks. Canvas scenes not yet audited one by one.
- Dependencies: After item_402 for the effects it reworks (same files).
- Execution order: 402, 401, 403 (parallel), 404, 405, 406.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
- 2026-12-16 roadmap driver: back to Ready, motion work parked (road_003 R1); waits for the owner's motion picks.
