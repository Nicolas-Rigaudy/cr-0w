## item_496_kind_scorecard_per_project_and_week - Kind scorecard per project and per week, with kinds that need work flagged
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 92%
> Confidence: 85%
> Progress: 85%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-21 17:58:46

# AI Context
- Summary: Code computes, per project and per kind, the last 7 days of work (count, cost, outcome) and a weekly per-kind table (success rate, mean cost, owner corrections). Kinds under a threshold are flagged. The weekly rollup prints the table.
- Keywords: scorecard, kind, success rate, cost, owner corrections, weekly, rollup, flag, supervisor, ops
- Use when: measuring how well each kind of work performs.
- Skip when: the Nest strip itself (item_497).

# Problem
- Nothing shows what kind of work ran on a project or which kinds fail. Research had no web and design passes were rejected three times before anyone counted.

# Scope
- In:
  - Core: `GET /api/state/kinds?project=<p>&days=7` and `?week=YYYY-Www`, built on the item_257 lanes and the item_494 units.
  - Per kind: count, done, failed, abandoned, mean and total cost, mean rounds, owner corrections.
  - Owner corrections (owner decision, 21 Dec plan answer): dig answers, answers that change a plan or report after round 1, review-fix rounds, and retro corrections tied to the run. The API answer lists the counted sources per kind.
  - Flag: a kind with at least 3 units in the week and a success rate under 60% or mean rounds over 2 is `needs_work`. Thresholds in `local/policy.yaml` (req_047).
  - Weekly rollup (`weekly` skill) adds one table per kind from this endpoint and names the flagged kinds.
  - Supervisor (owner decision, 21 Dec, replaces the Nest Work strip): when a kind turns `needs_work`, the supervisor posts one Inbox note naming the kind, the project and why. Once per kind per week.
- Out:
  - Nest screens (item_497). No per-kind view in Nest.
  - Queue log and the one report (queue flow step 8).

# Acceptance criteria
- AC1: The endpoint for cr-0w over a past week returns every kind that ran, with counts that match `crow runs` and the mission store for that week (counts and what was counted in the item).
- AC2: A fixture with a failing kind is flagged (test).
- AC2b: A fixture with one of each correction source (dig answer, round-2 answer that changes a plan, review-fix round, retro correction) counts four corrections for its kind (test).
- AC2c: A kind turning `needs_work` makes the supervisor post one Inbox note, not two in the same week (test).
- AC3: The weekly rollup draft shows the table; merged to main.

# AC Traceability
- request-AC6 -> AC1, AC2, AC3. Proof: per-kind numbers from code.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_090_work_kinds_rework`
- Primary task(s): (none yet)
- Depends on `item_494_core_serves_one_unit_per_mission`.
- Related: `item_257_core_serves_the_ops_timeline_lanes_and_run_history` (done), `item_072_token_baseline_cache_split` (cost split per kind).

# Priority
- Priority: Medium
- Rationale: Queue flow step 2 or the kinds section of the same note.

# Notes
- Read `local/owner-prefs.md` first.
- Check the real answer verbs in mission events first (`answer`, `dig`, `go`, `approve`, `pick` seen on 21 Dec).

## Progress 2026-12-24
Built on branch `mission/item-496-autopilot`, not merged. Runbook: `runbooks/kind-scorecard.md`.
- AC1: met. `GET /api/state/kinds`, handler run on real data for cr-0w, 2026-W51 (14 to 20 Dec). The live core still runs the old build.

| Kind | Units | Runs | Done | Abandoned | Rounds | Corrections | Cost | Flag |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| build | 62 | 66 | 61 | 1 | | | $121.96 | |
| design | 1 | 2 | 1 | 0 | 6 | | $1.91 | |
| plan | 1 | 2 | 1 | 0 | 2 | 1 (dig) | $1.85 | |
| research | 4 | 4 | 1 | 3 | 1 | | $6.81 | needs_work (25%) |

- What was counted: runs started in the week. A separate count of the ledger gives 74 runs (66 + 2 + 2 + 4), and the mission store gives 4 research, 1 plan and 1 design mission with runs that week. The ledger alone labels them 70 build and 4 review: a run of a mission takes the mission's kind here.
- AC2, AC2b: met. Tests in `tools/crow-core/internal/scorecard/scorecard_test.go`.
- AC2c: met. `tools/crow-core/kind_watch_tick_test.go`. The core tick posts the note, no model is woken.
- AC3: partly met. `crow-gather weekly` returns the table (`kinds.table`, `kinds.needs_work`; test in `tests/test_crow_gather.py`). The rollup draft does not show it yet.
- Answer verbs seen in mission events: `answer`, `dig`, `go`, `approve`, `pick`. `go` and `approve` are not corrections.
- Landing review fixes (branch `mission/item-496-autopilot`, not merged):
  - `msg` and `change` count as corrections too. `ok`, `no` and `abandon` do not.
  - `crow-runs history` exits when `cdx runs --since 30d` fails, and a run that ends or starts during the read is not `lost`.
  - The runs of a `review-fix` mission count as one fix per review.
  - `crow-gather weekly --since` asks for the kinds of the week it starts in.
- Skipped: the `weekly` skill is `local/hub-skills/weekly/SKILL.md`, private and outside the worktree. Add `kinds` to its Keys list and a rollup section `## Work by kind` that pastes `kinds.table`, then the `kinds.needs_work` lines.
- Left: that skill edit, the merge, a core rebuild and restart, then one weekly gather against the live core.
- 2026-12-24: landed on main (36619040). The `weekly` skill has `kinds` and `## Work by kind`. `crow-gather weekly` returns the table from the live core. Left for AC3: the first rollup draft that shows it.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-24T12:41:19.565883+00:00 | cdx | 4f18624ae4404ea982b7f89311c56f20 | autopilot-item_496_kind_scorecard_per_project_and_week | succeeded |  |  |

