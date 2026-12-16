## item_400_thread_freshness_threads_only_hold_work_not_tracked_in_logics_brief_asks_about_stale_ones - Thread freshness: threads only hold work not tracked in Logics, brief asks about stale ones
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-16 00:29:34

# AI Context
- Summary: Open threads hold only work not tracked in Logics; a recurring check asks the owner short questions about threads it can't verify.
- Keywords: thread, freshness, threads, only, hold, work, not, tracked, logics, brief, asks, about, stale, ones
- Use when: Thread list grows stale.
- Skip when: Logics item status (Logics is its own tracker).

# Problem
- Threads duplicated Logics items and went stale (57 closed on 08/12). Owner rule 08/12: threads only for things not in Logics, else two places to track.

# Scope
- In:
  - wrap, eod and brief: never add a thread for something with a Logics item; link the item instead.
  - A thread older than 7 days with no update: brief asks the owner one short yes/no (done / still on / drop) via AskUserQuestion or the Nest ask dock.
  - Closed threads move to Closed Threads.md with a reason (format used 08/12).
- Out:
  - Live checks against MRs/mail (item_399).

# Acceptance criteria
- AC1: wrap/eod/brief skills state the rule.
- AC2: Brief asks about stale threads, at most 3 per day.
- AC3: Answers close or refresh the thread with an archive line.

# AC Traceability
- AC1 -> owner check. Proof: skills/wrap, skills/eod, skills/brief and runbooks/open-threads.md state the rule (0ea78a4).
- AC2 -> owner check. Proof: `crow-threads stale` / gather key `stale_threads`, cap tested in tests/test_crow_threads.py::test_ask_today_caps_at_three_per_day (331e831).
- AC3 -> owner check. Proof: `crow-threads close` / `refresh`, tested in test_close_and_refresh (331e831).

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Created 2026-12-08 from the open-threads cleanup.
- 2026-12-15 run: branch `item-400-thread-freshness`, commits 331e831 (code: `crow-threads stale|close|refresh`, gather key `stale_threads`, tests) and 0ea78a4 (skills wrap/eod/brief, runbook). Not merged: status stays In progress.
- Stale threshold for the ask is 7 days (item scope); the existing `STALE` flag in `open_threads` stays at 14 days. Lines naming a Logics item are not asked about: `crow-threads reconcile` already proposes them.
- The ask cap is kept in `local/state/threads-asked.json` (machine state of the main checkout). A smoke test on 2026-12-15 left that file with test lines for that day only; the guard refused its removal. Harmless: main's brief does not read it yet and the next day overwrites it.
- Remains: owner check of AC1-AC3 on a live brief once merged. Full pytest: 6 failures, all also failing on main 8c65682 (butler_guard x3, isolation, module_inventory autopilot route, nest_settings engine names).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T19:42:30.241507+00:00 | cdx | ee97568c279244dd94562192225d87fb | item-400-thread-freshness | running |  |  |

# R1 landing 2026-12-16
- Closed as merged into item_451 (same rule, Done). Work landed by 8ed0fd78.
