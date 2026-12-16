## item_459_desk_done_pane_newest_first_and_missions_show_their_session - Desk Done pane newest first, and missions show their session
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
- Summary: Done pane sorts by end time; a mission whose work was a session shows that session instead of "no run yet"; a finished mission says what it did instead of "no live work".
- Keywords: desk, done pane, sort, mission, no run yet, no live work, handoff session, linked
- Use when: changing Desk panes or mission feed state.
- Skip when: Inbox work.

# Problem
- 2026-12-16 the owner (screenshot ~/Pictures/Screenshots/20261216_000907.png) saw Done open with old missions (4h to 12h) and none of tonight's 17 finished runs at the top.
  - tools/nest/src/data/deskPanes.ts panesOf pushes feed units first, then appends finished runs. Nothing sorts Done by time, so recent runs land at the bottom.
- Missions whose work ran as a handoff session show "no run yet".
  - tools/crow-core/internal/api/conversation.go missionConversation reads only d.Runs and answers 409 "mission has no run yet" when the work was a session.
- Tonight's runs are missing from Done entirely (owner, 00:15). bin/crow-runs (~line 1424) drops finished runs whose started_at local date is before today's cutoff, so at midnight every run of the evening vanished from the Desk.
- Finished missions read "no live work", which looks like nothing ran or it failed.
  - tools/crow-core/internal/work/work.go (missionUnit, ~line 478) sets Why "no live work" when no linked unit is live, even when a session or run finished.

# Scope
- In:
  - Done keeps recent finished runs across midnight: a rolling window (e.g. last 24h by ended_at) instead of the calendar-day cutoff for the Desk feed. Keep the day cutoff where a day total needs it (day_cost).
  - Done pane sorted by Since (end time), newest first, across missions, runs and sessions.
  - Mission conversation falls back to the mission's linked session (sessions rows with mission == id) when it has no run.
  - A mission that did its work itself (no linked run or session, the "subbox") must not look empty or failed: its row shows what it produced (outcome, report or answer count, its own last turn) and opening it shows its own conversation. Owner: "a mission without a subbox looks empty and thus having not worked".
  - A done mission's Why names its outcome: "session closed", "run done", "run failed", or "no work started" only when nothing was ever linked.
- Out:
  - Pruning old Done rows (the pane may cap at N, newest kept).

# Acceptance criteria
- AC1: Done lists rows by end time, newest first; a run that ended 10 min ago sits above a mission done 8h ago.
- AC2: Opening a mission whose work was a handoff session shows that session's conversation, not "no run yet".
- AC0: At 00:15 a run that ended at 23:50 still shows in Done.
- AC4: A done mission with no child unit shows its outcome on the row and its own conversation on open.
- AC3: A done mission with a finished session or run never reads "no live work"; it names what finished.

# AC Traceability
- AC1 -> deskPanes.ts panesOf sort. Proof: deskPanes.test.ts with mixed Since.
- AC2 -> conversation.go fallback. Proof: api test with a session-only mission.
- AC0 -> bin/crow-runs collect rolling 24h window. Proof: tests/test_crow_runs_feed_window.py.
- AC3 -> work.go mission why. Proof: link_test.go cases.
- AC4 -> work.go ownOutcome and conversation.go ownConversation. Proof: link_test.go TestDoneMissionNamesItsOutcome, conversation_mission_test.go TestOwnConversationOfVersions.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T23:11:51.300752+00:00 | cdx | 6a59ea26cf944e5fa4eb8a7a4b79246e | item-459-desk-done | running |  |  |


# Notes
- Branch `item-459-desk-done`, rebased on local main 850e42d1. Not merged: stays In progress until it lands.
- Commits: b988ecee (item), 5bb88c26 (24h feed window), 4c6ace7b (Done newest first), 58d405d0 (mission conversation fallback), a2438f44 (done mission outcome), 0eb84c3e (day cost keeps runs with no end time).
- AC0: `crow-runs json` (since today) reads `cdx runs --since 24h` and keeps runs that ended in the last 24h. `day_cost` stays on the calendar day.
- AC1: `newestFirst` sorts Done by Since, rows with no time last.
- AC2: fallback order: core run, live session or run of the mission, newest finished run, session parked on a limit, last session seen for the mission, the mission's own versions. 409 "mission has no work yet" when none.
- AC3/AC4: a done linked mission reads "session closed", "run done" or "report vN"; "no work started" only when nothing was linked. `work.Settle` applies closed sessions added after Build. A done core mission reads "report vN" or "run <cause>". Nest already shows `why` on the Desk row: no Nest change.
- Remaining: the last session seen per mission lives in memory only; after a core restart a closed handoff session that left the scan falls back to the mission's versions or 409. The own conversation lists version summaries, questions and answers, not the report file body.
- Tests: go test all pass, vitest 762 pass. Python: tests/test_crow_threads.py::test_daily_runs_once_and_feeds_the_brief fails on main too (date-bound, file untouched here). Full pytest suite not run (times out past 2 min); runs/work/mission/desk subset passes otherwise.

# R1 landing 2026-12-16
- Closed: merged by 34749370, every AC met. Known limit kept: the last session seen per mission lives in memory only.
