## item_498_autopilot_gate_dependencies_owner_gates_and_order - Autopilot gate: dependencies, owner gates and roadmap order
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95%
> Confidence: 90%
> Progress: 90%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 10:02:02

# AI Context
- Summary: Before autopilot starts an item it checks dependencies on main, owner gates and roadmap order, so it can run cr-0w unattended.
- Keywords: autopilot, gate, dependencies, owner, roadmap, order
- Use when: changing which Ready item autopilot starts.
- Skip when: changing how finished work lands (item_275) or the Projects page switch (item_445).

# Problem
- `internal/autopilot` starts the newest Ready item of a project. It does not read dependencies, so item_491 could start before item_490 is on main.
- It has no gate for items that need the owner. It only skips Notes that match skipped or blocked, a word match that also catches harmless notes (item_445).
- Two starts in one checkout collide unless each run has its own worktree.

# Scope
- In:
  - Dependencies: an item starts only when every item named in its `# Dependencies` section is Done on main and has no unlanded branch (`crow_lib.unlanded`).
  - Owner gate: an explicit `> Gate: owner` header line on an item holds it. An open question, a design pick or an external account needs that line. Replace the Notes word match with the header.
  - Order: a roadmap's order first, then the request's `# Backlog` order, then the current order.
  - Each autopilot run gets its own worktree and branch, and its prompt names `local/owner-prefs.md` and the item's acceptance criteria as end state.
  - `crow core autopilot plan <project>`: read only, prints what would start next and why each other Ready item is held.
  - Backfill: read every cr-0w Ready item and add the gate header where the owner is needed. List them in the report.
- Out:
  - Landing (item_275), quota pacing, the Projects page switch (item_445).
  - Switching autopilot on.

# Acceptance criteria
- AC1: An item whose dependency is not Done on main is held with the reason (test).
- AC2: An item with `Gate: owner` never starts (test).
- AC3: Items start in roadmap then request order (test).
- AC4: Two items of one project run in two worktrees (test with a fake dispatch).
- AC5: `autopilot plan cr-0w` on the real backlog starts nothing and holds items 491 to 493 while item_490 is unlanded.

# AC Traceability
- Owner request 2026-12-22 (cr-0w on autopilot once it is safe) -> AC1 to AC5.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_087_see_core_decisions_quota_blockers_and_a_fuller_queue`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Condition for switching autopilot on for cr-0w.

# Notes
- Queue flow research (vault, 2026-12-18), steps 1 and 3 of the migration order.
- Branch `item-498-autopilot-gate` (worktree `cr-0w.wt/item-498-autopilot-gate`). Built, not on main yet: the item stays open until it lands.
- Gate logic lives in `bin/crow_gate.py`, called by `crow-ready json --gate`. It reuses `crow_lib.unlanded`. Go `internal/autopilot` sorts by the gate order, skips held items and dispatches each start with `--worktree item-<n>-autopilot`.
- Dependencies come from `# Dependencies` (verb clauses or bare ref lists) and from `# Links` lines with a verb (`Depends on`, `Needs`, `Requires`, `Waits on`, `After`). `Blocks` and `Feeds` are not dependencies. Done or Archived on the base branch counts as landed.
- Roadmap order reads Active roadmaps only and skips parked milestones, parked lines and `(...)` asides.
- AC1 to AC4: `tests/test_crow_gate.py` and `internal/autopilot` tests (`TestHeldItemNeverStarts`, `TestFollowsGateOrder`, `TestEachRunGetsItsOwnWorktree`, `TestPlanStartsNothing`).
- AC5: `crow-core autopilot plan cr-0w` on the real backlog starts nothing. Items 491, 492 and 493 are held on item_490 (Ready on main, unlanded branch `item-490-kind-files`).
- Backfill: `> Gate: owner` added to items 035, 036, 080, 081, 090, 098, 152, 163, 165, 183, 184, 189, 192, 207, 221, 228, 241, 242, 243, 244, 245, 248, 249, 327, 396, 398, 402, 403, 404, 405, 406, 418, 465, 485. Reasons: owner pick, rating or trial, external account or secret, physical tower access.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T09:42:42.494935+00:00 | cdx | 43778ef0d4f14787880e12893d03f5d5 | item-498-gate | succeeded |  |  |

