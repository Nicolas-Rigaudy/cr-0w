## item_457_inbox_shows_only_open_questions_and_closes_signals_once_answered - Inbox shows only open questions and closes signals once answered
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 70%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: inbox, shows, only, open, questions, closes, signals, once, answered
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- 2026-12-15 the owner saw two Inbox rows they could not clear and that asked nothing of them:
  - signal 438a4ee5:1 from the autopilot run on item_416 (level question). The owner had already answered it via ask af4543 (pick recorded in item_416, commit f6a749f). The signal stayed open: an answer given through another ask or session never closes the run signal.
  - research fyi 20261111-research-nest-ac2-q2/v2, an old report. FYIs count in the Inbox but render read only under Reports, with no Hide.
- Nest Inbox.tsx shows Hide on an open signal only in its detail pane; the owner found no clear action on either row.
- Both were hidden from the hub with `crow inbox hide` (surface hub).

# Scope
- In:
  - A run signal closes when its question is answered by another route (ask, session reply, item note naming the pick), or when its run ends.
  - Info, warning and fyi rows never count as "needs you" in the Inbox; they go to Reports or the run detail.
  - Every row the Inbox shows has a visible clear action (Hide or Done) in the list or detail.
- Out:
  - Changing how runs raise signals.

# Acceptance criteria
- AC1: A signal whose run has ended, or whose ask is answered, no longer shows as open in the Inbox.
- AC2: The Inbox count and list hold only rows that wait on an owner answer; fyi and info rows do not count.
- AC3: Any row left in the Inbox can be cleared from Nest in one tap.

# AC Traceability
- AC1 -> signal close on answer or run end. Proof: test with a signal answered by an ask.
- AC2 -> inbox filter. Proof: Inbox.tsx test with an fyi and an info signal.
- AC3 -> clear action. Proof: render test, every row kind shows Hide or Done.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Generated locally by logics-manager.
- 2026-12-15 build on branch `item-457-inbox` (worktree cr-0w.wt/item-457-inbox), not merged.
  - AC1 done. crow-runs writes the runs of stored signals that cdx no longer counts as running to `local/state/run-signals-ended.json` on every full sweep. crow-core shows a question signal as answered when its run is in that file, or when a crow ask of the same project naming the same item (`item_416`, `item 416`) was answered after the signal. Tests: `TestSignalClosesOnAnswer` (Go), `test_sweep_closes_signals_of_ended_runs` (pytest).
  - Effect to know: runs end soon after they signal, so a run question now leaves the Inbox once its run ends. The run's final report still reaches the hub through the run-finished event.
  - AC2 done. The Inbox rows already left fyi out; the Reports link on the Inbox showed the fyi count while Reports never lists those rows. The count is gone. Run warnings and blocked signals never reach the Inbox (core keeps questions only). Test: `toAnswer` holds only rows that wait on an answer.
  - Skipped: "item note naming the pick" as a close route (no stable link from a note to a signal).
  - Skipped: AC3. Asks and signals show Hide, mail Done, and a waiting session Open in the detail pane; a Hide on each list row is a layout change and needs an owner pick of the look first. Old open fyi rows have no surface to clear them from Nest; `crow inbox hide` still clears them.
  - Pre-existing failures on main, unchanged: test_crow_isolation continuing run, test_module_inventory (no brick for GET /api/autopilot), test_nest_settings engine names.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T19:09:58.370075+00:00 | cdx | 9f45b0c626b148cc9ea1a9bfc508a4c3 | autopilot-item_457_inbox_shows_only_open_questions_and_closes_signals_once_answered | running |  |  |

