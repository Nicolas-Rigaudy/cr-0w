## item_494_core_serves_one_unit_per_mission - Core serves one work unit per mission with kind, round, cost and attempts
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Core's work state groups a mission and its runs into one unit with kind, round, cost so far and the runs as attempts. Sessions stay their own unit with a live flag.
- Keywords: core api, work state, mission, run, attempt, kind, round, cost, session, live, desk
- Use when: changing what the work state returns for missions and runs.
- Skip when: the Nest rendering (item_497).

# Problem
- The work state lists a mission and its cdx run as two items. Desk joins them by hand (`missionOfRun`, `liveSessionOf` in `Desk.tsx`). Neither carries the mission kind.
- The owner cannot tell from Desk what kind of work runs or how far it is.

# Scope
- In:
  - Work unit per mission: `kind`, `round` (current version), `rounds_cap`, `cost_usd` (sum of its runs), `budget_usd`, `state`, `attempts` (run ids with start, end, account, cost, cold or warm).
  - A run that belongs to a mission no longer appears as its own unit. Dispatch runs without a mission keep their unit and carry their kind from item_491.
  - Sessions carry `live: true` when the owner is attached.
  - Contract and schema updated; contract test covers the new fields. The deck keeps working.
- Out:
  - Nest screens (item_497).
  - Scorecard (item_496).

# Acceptance criteria
- AC1: The work state for a mission with two runs returns one unit with two attempts and the summed cost (test).
- AC2: Each unit has its kind (test over every mission kind and dispatch kind).
- AC3: Contract test passes; merged to main.

# AC Traceability
- request-AC4 -> AC1, AC2, AC3. Proof: one unit per mission in the API.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_090_work_kinds_rework`
- Primary task(s): (none yet)
- Related: `item_257_core_serves_the_ops_timeline_lanes_and_run_history` (done, run history and week totals), `item_177_chat_inside_any_session_or_mission_run_from_nest` (done).

# Priority
- Priority: Medium
- Rationale: Queue flow step 2 or the kinds section of the same note.

# Notes
- Read `local/owner-prefs.md` first.
- Before designing the fields, read the current work state answer from core on the tailnet and the Desk joins.

# Progress
- Built on branch `item-494-unit-per-mission`. On main since 2026-12-22.
- The mission or dispatch kind is served as `work_kind`. `kind` keeps the unit type (mission, run, session...).
- `attempts` lists every run of the mission of the last 30 days, oldest first. `cost_usd` sums the runs with a known cost; a live run has none yet.
- A listed attempt keeps its row state and its Push, Land and Open MR actions.
- `live` is true when a tmux client is attached to the session, or when it runs in a terminal outside tmux.
- `bin/crow-runs json` gives the facts: `mission_runs`, `run_kind`, `cold`, `attached`.
- Nest: `workOf` (`tools/nest/src/data/work.ts`) turns the attempts back into run rows, so screens stay as they are. item_497 removes that step.
- Open: item_491 is not landed. The dispatch kind is read from the ledger's current `kind`.
- AC1: done, `TestMissionIsOneUnit`. AC2: done, `TestEveryUnitHasItsKind`. AC3: contract test passes; the merge is left.

# Landed
- On main since 2026-12-22: 4a04d617.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T10:53:02.192819+00:00 | cdx | f0292b3f69314d9691c5ad896c2cb6b9 | item-494-units | succeeded |  |  |
| 2026-12-22T10:11:06.304338+00:00 | cdx | 67b7033c30024c539826f0747a82b3f3 | item-494-units | failed |  | budget |

