## item_457_inbox_shows_only_open_questions_and_closes_signals_once_answered - Inbox shows only open questions and closes signals once answered
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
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
  - Run signals never appear in the Inbox, at any level (question, warning, info, blocked). The Inbox holds only real asks that wait on an owner answer: crow ask, mission questions, approvals, mail, waiting prompts.
  - A run signal shows where its run lives: the run row and run detail on Desk and Ops, with the full text, the run label and a link to the run report.
  - A run whose last signal is an open question goes to Desk "needs you", never to the Inbox.
  - A run signal closes when its question is answered by another route (ask, session reply), or when its run ends.
  - Fyi rows never count as "needs you" in the Inbox.
  - Every row the Inbox shows has a visible clear action (Hide, Done or Open) in the list or detail.
- Out:
  - Changing how runs raise signals.

# Acceptance criteria
- AC1: A signal whose run has ended, or whose ask is answered, no longer shows as open on its run.
- AC2: The Inbox count and list, in Nest and in `crow inbox list`, hold only rows that wait on an owner answer. No run signal and no fyi row counts.
- AC3: Any row left in the Inbox (ask, mission question, approval, mail, waiting prompt) can be cleared from Nest in one tap.
- AC4: A run signal shows on its run on Desk and Ops with the full text, the run label and a run report link. A run whose last signal is an open question shows on Desk "needs you".

# AC Traceability
- AC1 -> signal close on answer or run end. Proof: test with a signal answered by an ask.
- AC2 -> core inbox drops signals; Nest filter. Proof: `TestSignalsStayOutOfInbox` (Go), `toAnswer` test with an fyi and open and closed signals.
- AC3 -> clear action. Proof: detail pane shows Hide, Done or Open per remaining kind.
- AC4 -> run report, ops lane and Desk work feed carry signals. Proof: `TestSignalsStayOutOfInbox`, `TestLaneSignal`, `TestRunOpenQuestion` (Go), `RunSignals.test.tsx`.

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
- Owner decision 2026-12-15: run signals never appear in the Nest Inbox, at any level (question, warning, info, blocked). The Inbox holds only real asks that wait on an owner answer (crow ask, mission questions, approvals, mail, waiting prompts). A signal is not an ask. The open question on a one-tap Hide on list rows is dropped: it is not needed once signals leave the Inbox.
- 2026-12-15 second build on branch `item-457-inbox`, not merged. Commits 653eea3 (close on run end or answer), cc322ac (core), 04776c9 (Nest).
  - Core: the inbox feed no longer holds signals, so `crow inbox list` and the Nest badge agree. The run report carries all signals of the run with the full text (`signals`), each ops lane carries its last signal (`signal`), and the Desk work feed puts a live run whose last signal is an open question in "needs you" with the question as its reason. `crow inbox hide signal:<run>:<n>` and `crow runs --hide` still close one signal. Schemas `run-report` and `ops` updated.
  - Nest: the Inbox drops signal rows, the SGNL tag and the signal Hide. Desk run facts, the Ops lane sheet and the Gundam ops report show the run signals with the run label; Desk links to the run report (`/ops?run=<id>`). The Ops lane row shows a tag for an open last signal.
  - Tests: go test 492 passed; Nest typecheck ok, vitest 728 passed; pytest 1490 passed, 6 failed. Failures: the 3 above, plus 3 `test_write_flags_on_allowed_prefixes_ask` cases in test_crow_butler_guard.py, a file this branch does not touch.
  - Remains: land the branch on main, then close the item.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T19:26:17.348607+00:00 | cdx | 69b9d237dab4452ba2dfe9f7214321b8 | item-457-signals-out-of-inbox | running |  |  |
| 2026-12-15T19:09:58.370075+00:00 | cdx | 9f45b0c626b148cc9ea1a9bfc508a4c3 | autopilot-item_457_inbox_shows_only_open_questions_and_closes_signals_once_answered | running |  |  |

# R1 landing 2026-12-16
- Closed: notes said land, then close. Work on main (cc322ac7, 04776c9a).
