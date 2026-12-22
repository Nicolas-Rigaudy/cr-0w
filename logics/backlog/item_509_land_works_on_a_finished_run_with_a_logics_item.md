## item_509_land_works_on_a_finished_run_with_a_logics_item - Land works on a finished run with a Logics item
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95
> Confidence: 90
> Progress: 100%
> Complexity: Low
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Stop the run record from dirtying the run worktree, which makes Land refuse every finished run linked to an item.
- Keywords: land, worktree, uncommitted, record-run, executions
- Use when: changing how a run is recorded or landed
- Skip when: work repos (they record in the main checkout and never land)

# Problem
- Owner, 2026-12-22: "item 491 landing didnt work basically landing button never works".
- Cause: when a run ends, `record_run` in `bin/crow-runs` runs `logics-manager flow record-run` in the run's own worktree. It edits the item's Executions table after the run's last commit. `land()` in `tools/crow-core/internal/land/land.go` then refuses: "run worktree has uncommitted changes".
- `local/state/autopilot/landings.jsonl` holds 4 landings, none landed. Two stopped on this (item_503, item_491). The other two stopped on a red shellcheck in archeotech-shell, a separate and correct refusal.

# Scope
- In:
  - After the final record in a personal repo's run worktree, commit that one doc on the run's branch, as `chg[MD]: item_NNN run record`. Only when the doc had no other change before the record, and never on main.
  - Land commits the same leftover itself when the only change in the worktree is Executions rows of the run's linked item. This covers runs that ended before the fix. Any other change still refuses.
  - The refusal names the files that block it.
- Out:
  - Landing without the check, or landing work repos.
  - A new look for the Land button.

# Acceptance criteria
- AC1: After a finished run linked to an item in a personal repo, its worktree is clean and the record is committed on its branch (test).
- AC2: Land succeeds on a worktree whose only change is the linked item's Executions rows (test on a temporary repo, through to main moving).
- AC3: Land still refuses when any other line or file is changed, and names the file (test).
- AC4: Work repos and runs without an item behave as before (test).
- AC5: A failed commit of the record is a warning and never fails the run's notice (test).
- AC6: Merged to main, core rebuilt and restarted, then one real finished run lands from the Nest button.

# AC Traceability
- owner ask -> AC1, AC2, AC3, AC4, AC5, AC6. Proof: crow-runs and land tests, then a landing in `landings.jsonl` with state landed.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (none, owner ask in hub session 2026-12-22)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Every finished run waits on this button.

# Notes
- 2026-12-22: cause read in the code and matched to `landings.jsonl`. item_504's worktree holds the same leftover, a real case for AC2.

- 2026-12-22 15:58: row-phone-text (run 602241a8, no linked item) landed from the button, the first landing ever. This confirms the cause.
- That landing took 13 minutes, all of it the full check with two others running beside it. Say in the report what Nest shows during that wait; do not redesign it.
- 2026-12-22: built on branch `item-509-land-record`, not merged. AC1 to AC5 are covered by `tests/test_crow_runs_record_commit.py` and `tools/crow-core/internal/land/record_test.go`. AC6 is open.
- A run whose only commit is its run record has nothing to land: Desk offers no Land button for it, and `crow doctor` does not list its branch.
- 2026-12-22, night: AC6. Run `56e92b90` landed on main as `59c2461f` through the route the Nest button calls (`POST /api/dispatch/{run}/land`), with rebase, full check and push done by core. The button itself was not clicked. Two wrong refusals seen on the way are filed in `item_543_land_shows_every_failure_its_step_and_the_elapsed_time`.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T15:37:27.761735+00:00 | cdx | 42f165a403a54b89aa7c48e3ba911abc | item-509-finish | succeeded |  |  |

