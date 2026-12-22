## item_525_one_queue_file_with_manual_and_auto_entries - One queue file with manual and auto entries
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 80%
> Progress: 0%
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
- AC1 -> this item. Proof: test on copies of the files.
- AC2 -> this item. Proof: search.
- AC3 -> this item. Proof: test.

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
- `item_371` still describes the AFK batch file. Realign it when this lands.

# Dependencies
- `item_524_gate_kind_and_source_fields_on_items`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
