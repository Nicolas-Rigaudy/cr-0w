## item_525_one_queue_file_with_manual_and_auto_entries - One queue file with manual and auto entries
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 80%
> Progress: 90%
> Complexity: High
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: One queue in crow-core replaces the AFK queue, the scheduled starts and the launch queue.
- Keywords: queue, manual, auto, when, not_before, daily
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- Three files hold queued work: `afk/queue.md`, `schedule/starts.json` and `launch-queue.json`. No single order exists.

# Scope
- In:
  - Entries with `by: manual` or `by: auto` and a `when`: now, next, tonight or a daily rule, with `not_before`.
  - Migration of the entries of the three old files, then their retirement.
  - The butler and the Start card write the same entries. API for `item_443_start_card_centred_popup` and `item_371_queue_a_logics_item_or_add_it_to_the_afk_batch_from_nest`.
- Out:
  - Nest screens: they follow their approved boards.

# Acceptance criteria
- AC1: An entry from each old file is migrated and starts as before.
- AC2: The three old files have no reader or writer left.
- AC3: A manual entry runs before the auto ones.

# AC Traceability
- AC1 -> this item. Proof: `tests/test_crow_queue.py` (`test_migrate_moves_every_entry`, `test_a_migrated_launch_drains_as_before`) and the tonight and daily tests in `tools/crow-core/internal/queue`. AFK jobs are listed and never auto-started, as before.
- AC2 -> this item. Proof: `test_no_reader_or_writer_of_the_old_files_is_left`. Only the migration (`bin/crow_queue.py`) and its runbook name them.
- AC3 -> this item. Proof: `test_drain_runs_manual_before_auto`, `test_auto_waits_behind_a_manual_launch_for_the_same_account`, Go `TestManualStartsBeforeAuto`.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_093_queue_flow_one_code_queue_and_a_daily_groomer`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Queue flow step 4 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.
- `item_371` now describes `POST /api/queue`.
- Branch: `mission/night-525`, not on main yet. Left: `crow queue migrate` on the real files, then one migrated launch started by the live core.
- Migration and undo: `runbooks/core-service.md`.

# Dependencies
- `item_524_gate_kind_and_source_fields_on_items`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T23:05:02.165877+00:00 | cdx | 4fe73123d0da4b7ab4f9a362e1502a15 | night-525 | succeeded |  |  |

