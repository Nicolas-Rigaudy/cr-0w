## item_402_motion_effects_deeper_research - Deeper research for the weaker motion effects
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Gate: owner
> Understanding: 90%
> Confidence: 85%
> Progress: 80%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 10:10:53

# AI Context
- Summary: Bring the lower-effort picked effects up to the web-panels and Ultron bar with real research per effect.
- Keywords: deeper, research, weaker, motion, effects
- Use when: Deepening one Lab effect family.
- Skip when: Screen integration work.

# Problem
- Owner (2026-12-08): depth is uneven. Web holo screens are close to the Ultron bar, others are lower effort. Every pick except A7 stays, but each needs polish and deeper study.

# Scope
- In:
  - Per effect: references (FUI, game HUDs, Ultron shots on nexus #9), a short note in the vault nest-motion folder, then a rework in the Lab.
  - Start with the weakest: A3 Line swap, A4 Test grid, A6 Assembly, P2 Planet strip, D1 Ticker, H1 Gone stale.
- Out:
  - A7 Drones (item_403).
  - Gundam-only rules (item_401).

# Acceptance criteria
- AC1: Each reworked effect has a vault note with its references and the signal it maps to.
- AC2: Owner rates the reworked set in one Inbox ask with before/after shots.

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
- 2026-12-09 overnight: reworked D1, H1, H2, G1/G2, C1, B2, P2, A6, W7; new F2 packet trace scene. Notes in vault `Research/nest-motion/Overnight rework.md`. Owner review pending (ask 20261208-234605-c00c33). Not yet reworked: A8 spark wave, E3 reset ring, F1 new row.
- Dependencies: None. Run before item_401 on the same effects.
- Execution order: 402, 401, 403 (parallel), 404, 405, 406.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
- 2026-12-16 roadmap driver: back to Ready, motion work parked (road_003 R1); waits for the owner's motion picks.
