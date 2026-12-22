## item_542_a_core_restart_waits_for_the_butler_turn_and_any_landing - A core restart waits for the butler turn and any landing
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 80%
> Progress: 100%
> Complexity: Medium
> Theme: butler
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Make a core restart wait for running work, and keep landing checks alive through it.
- Keywords: core, restart, landing, systemd scope
- Use when: building this fix.
- Skip when: the work is another part of `req_094`.

# Problem
- Five core restarts on 2026-12-22 cut live work. 16:06 killed a landing test run and cost about 40 minutes. 16:46 cut the butler's own turn.
- The unit has `KillMode=mixed` and nothing checks for running work first.

# Scope
- In:
  - `crow core restart` waits for the end of the butler turn and of any landing (owner decision 2026-12-22).
  - A "restart now" option says what it cuts.
  - Landing checks run in their own systemd scope, as dispatched runs do (`own_scope` in `bin/crow_term.py`).
- Out:
  - Changing what triggers a rebuild.

# Acceptance criteria
- AC1: A restart asked during a landing test run happens after the run ends.
- AC2: A restart asked by the butler itself does not cut its turn.
- AC3: Restart now names the work it cuts.

# AC Traceability
- AC1 -> this item. Proof: `TestRestartWaitsForTheLanding`. Live 2026-12-22: asked 23:23:22 during a landing, core restarted 23:29:21, after it landed.
- AC2 -> this item. Proof: `TestRestartWaitsForTheButlerTurn`, `TestHoldWaitsForTheTurn`. Live 2026-12-22 23:48: the butler asked for the restart, its reply finished, core kept running and waited for a landing. A restart asked by hand at 23:43 also waited for a reply.
- AC3 -> this item. Proof: `TestRestartNowNamesWhatItCuts`, `TestRestartCommand`.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_094_butler_fixes_after_the_22_december_review`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Fix 5 of 12.

# Notes
- Source: vault `CR-0W/Research/2026-12-22 Butler review.md`. Read the matching problem and fix before building.
- Files: `bin/crow core restart`, `tools/crow-core/internal/land`, `bin/crow_term.py`.
- Built on branch `mission/night-542`, not on main yet. Core does the waiting (`tools/crow-core/restart.go`); `crow core restart` asks it and returns.

# Dependencies
- `item_539`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T21:55:41.477246+00:00 | cdx | d9f2c11392174ea4876c1fd8229967c8 | night-542 | succeeded |  |  |
