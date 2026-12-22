## item_403_drones_effect_redo - Drones effect redo
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Gate: owner
> Understanding: 95%
> Confidence: 90%
> Progress: 85%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 10:10:49

# AI Context
- Summary: Redo or drop A7 Drones, the one effect the owner rejected.
- Keywords: drones, effect, redo
- Use when: Working on the agent/subagent visual.
- Skip when: Other effects.

# Problem
- Owner (2026-12-08): drones is the only effect that is really lacking.

# Scope
- In:
  - Find what subagents should look like as a scene (what signal: count, progress, which agent).
  - Two or three new options as Lab variants, shown in an Inbox ask.
- Out:
  - Screen integration.

# Acceptance criteria
- AC1: Two or more new options in the Lab, each mapped to a real subagent signal.
- AC2: Owner picks one or drops the effect in an Inbox ask.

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
- Dependencies: None.
- Execution order: 402, 401, 403 (parallel), 404, 405, 406.
- Branch: `motion-drones` (not on main yet).
- 2026-12-09: the A7 row is replaced by three Lab rows. Each works in cyber, gundam and modern, with calm mode.
  - A7a Squad roster: count, tool-call lamps per agent, OK/FAULT stamp.
  - A7b Sortie lanes: time out as a bar, a tick per tool call, return to the bay.
  - A7c Contact radar: range = time out, blink per call, return to the centre.
- The signals come from `subagents_active` and the `subagents/*.jsonl` transcripts. No progress % is needed.
- Research and shots are in the vault: `Research/nest-motion/Drones redo.md`, `drones-redo/`.
- Left: the AC2 Inbox ask for the owner's pick.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-08T23:36:13.212366+00:00 | cdx | 0416646eb76843428fa162da7f125341 | Drones effect redo | succeeded |  |  |


# Notes 2026-12-09
- Owner kept A7a Squad roster, A7b Sortie lanes and A7c Contact radar as styles (ask 20261208-234604-f596f5), and asked for drones that animate agent interactions.
- Built A7d Crew on main (1a36202): supervisor drone dispatches, receives a message, asks the owner, relays the answer; the run returns done; a second run works in parallel. Live in Nest.
- Waiting on ask 20261208-235821-13da6d: whether A7d is the base for per-agent drones.
- Owner dropped drones after A7d (2026-12-09). Follow-up: agent interactions concept (vault Research/nest-motion/Agent interactions.md, ask 20261209-000610-c82ce2).
- 2026-12-16 roadmap driver: back to Ready, motion work parked (road_003 R1); waits for the owner's motion picks.
