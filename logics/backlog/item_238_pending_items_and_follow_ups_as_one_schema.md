## item_238_pending_items_and_follow_ups_as_one_schema - Pending items and follow-ups as one schema read by brief, routines and Inbox
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95
> Confidence: 85
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-11-19 18:10:58

# AI Context
- Summary: Define the 'pending items' schema Paul uses (decisions, follow-ups with due/priority/who/expected, recently settled purged after 14 days) as a crow concept stored as Markdown with a minimal schema, read by brief, routines and the Inbox `followup` kind.
- Keywords: pending items, follow-ups, waiting, schema, brief, inbox
- Use when: touching follow-ups or the waiting list.
- Skip when: Inbox UI.

# Problem
- Paul tracks everything in one EN_ATTENTE file rendered by crow-board (§4.3). The owner's equivalent is the Waiting section of Open Threads. Two formats, no shared reader.

# Owner decisions (2026-11-19)
- The second user builds the pending items schema on a branch from main and sends a patch; review it here like item_229.

# Scope
- In:
  - Schema (Markdown table with fixed columns, or front matter list), parser in bin/ with tests.
  - Open Threads Waiting section and Paul's file both readable through it.
  - brief and Inbox `followup` read it; purge of settled rows after N days configurable.
- Out:
  - Changing the owner's Open Threads format beyond what the parser needs.

# Acceptance criteria
- AC1: Both files parse without loss.
- AC2: A follow-up past due shows in brief and in Inbox Waiting on others.
- AC3: Settled rows older than N days are purged by the tidy step.

# AC Traceability
- req_064_paul_s_feedback_and_a_modular_public_crow-AC -> This backlog slice. Proof: Both files parse without loss.
- AC1 -> `bin/crow-pending check` on the real files (read only, counts only, checksums unchanged). Second user's pending file: lossless, 217 lines, 7 sections, 7 blocks, 11 tables (48 rows, rows before a separator kept), 74 bullets, 122 items (draft 3, waiting 6, decision 21, file 14, paused 5, note 11, settled 53, intro 9); a grep count of pipe and bullet lines per section matches. Second user's Open Threads note (free-form bullets): lossless, 43 lines, 2 sections, 30 items. Owner's Open Threads format: `tests/fixtures/pending/threads.md` (runbook format) in `tests/test_crow_pending.py`. Commit 06e7975.
- AC2 -> brief: `crow-gather brief` returns `pending.overdue` and the brief skill lists it (`test_gather_brief_shows_the_overdue_followup`, commits 1fe0040, fe04fa9). Inbox: `crow-pending inbox` emits `followup` rows in group `waiting`, most overdue first (`test_cli_inbox_lists_overdue_followups_first`). Core Inbox: the `followup` source adapter in crow-core (`internal/mission/followup.go`) runs `crow-pending inbox` and lists the rows after the other open rows, in crow-pending order, most overdue first (`TestFollowupRowsJoinTheInboxMostOverdueFirst`). Nest renders them under Waiting on others (`Inbox waiting on others (item_238)` test). Branch `item-238-followup-inbox`, commits 50fffefa, e97094b2.
- AC3 -> `crow-tidy --apply` purges settled rows older than `pending_settled_days` (default 14), dry run without `--apply`, undated rows kept (`test_tidy_step_purges_with_apply`, `test_settled_days_is_configurable`). Dry run on the second user's file: 1 row due. Commits 06e7975, 1fe0040.

# Dependencies
- Inbox kind model item.

# Links
- Request: req_064_paul_s_feedback_and_a_modular_public_crow.

# Priority
- Priority: Medium
- Rationale: Shared need between both users.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T22:07:41.131248+00:00 | cdx | 140cb97807a64167af577aabc43e99fb | item-238-followup-inbox | running |  |  |
| 2026-11-19T17:21:04+00:00 | second user | - | item-238-pending | succeeded |  | fork branch item-238-pending, 4 commits e800aeb..fe04fa9; patch sent; Inbox core adapter left to item_223 |

# Delivery (2026-11-19)
- Branch `item-238-pending` from main 1569e72, sent as a patch for review here.
- `bin/crow_pending.py` (schema, parser, loss check, purge), `bin/crow-pending` (list, check, inbox, brief, purge), `runbooks/pending-items.md`.
- Config in the core brick: `pending_files`, `pending_settled_days` (14), `pending_sections`, `pending_columns`. English defaults only; another language sets its aliases in crow.yaml.
- Open Threads gains one optional marker, `📅 YYYY-MM-DD` (Obsidian Tasks due date). Nothing else changes in its format.
- Left: the core Inbox `followup` adapter (item_223 owns the kind model).
- Full suite: 764 passed, 4 failed; the same 4 fail on origin/main 1569e72 (isolation and sandbox tests need `pasta` and the default permission on this machine; `bin/crow-routine` is in no module manifest).

# Owner decisions (2026-11-23)
- Inbox: item_223's `followup` source runs `crow-pending inbox` (JSON rows) for now.
- Purge: the brief keeps running the purge, on `pending_files` only. Open Threads is never purged: a `- [x]` line keeps the date it was written, so an old thread ticked today would go at the next brief without its crow-log entry. Ticked lines show in the brief as `done_to_log` (`test_purge_never_touches_open_threads`).
- Config: the `pending_*` keys stay in the core brick until item_262.
- Open Threads: the optional `📅` due date is accepted.

# Tasks
- `task_026_pending_items_and_follow_ups_as_one_schema_read_by_brief_routines_and_inbox`

# Audit 2026-12-08
- Progress set to 80%. Built: 0ffad1a,611ec06: bin/crow_pending.py, bin/crow-pending, tests, bin/crow-tidy purge, crow-gather brief, runbooks/pending-items.md. Left: Core Inbox followup adapter not wired (AC2 Inbox half)

# Delivery (2026-12-15)
- Branch `item-238-followup-inbox` from main, not merged. Ready to land after the owner's live check.
- 50fffefa: core. `Env.Followups` runs `<engine>/bin/crow-pending inbox` (20 s timeout, cached one minute). Rows get kind, type and source `followup`, a `followup` object (who, expected, due, overdue_days, since, origin, answer), no verbs. The inbox version stamp includes the follow-up output, so the store resyncs when a line changes. Reply and hide are refused: a follow-up is settled by editing its source line. Show gives a one-line summary with the origin. Contract and `inbox.schema.json` gain the `followup` type, source and object.
- e97094b2: Nest. `waitingOn` keeps core order; follow-ups stay out of To answer and out of the home ask counts. Rows show who, expected, origin and "N days late", "due D" or "since S". Phone, fold and gundam layouts.
- Signals stay out of the Inbox (item_457): nothing in the signal path changed.
- Tests: crow-core `go test ./...` 496 passed. Nest typecheck clean, vitest 732 passed. Python `pytest tests` 1490 passed, 6 failed, none in touched files: `test_crow_butler_guard::test_write_flags_on_allowed_prefixes_ask` (3 params), `test_crow_isolation::test_continuing_an_isolated_run_stays_in_its_sandbox` (needs `pasta`), `test_module_inventory::test_every_piece_has_a_known_brick` (`GET /api/autopilot` has no brick), `test_nest_settings::test_engine_names_match_nest_modules_ts`. Not rerun on main in this run.
- Skipped on purpose: no Nest dist rebuild, no core restart. The owner checks it live after both.
- Left: the live check, then merge. Follow-up rows are display only (no open action). The inbox schema id patterns still miss the `ask:` and `afk:` ids (older drift, left as is).

# Notes
- Task `task_026_pending_items_and_follow_ups_as_one_schema_read_by_brief_routines_and_inbox` was finished via `logics-manager flow finish task` on 2026-12-16.
