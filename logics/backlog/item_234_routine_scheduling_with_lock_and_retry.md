## item_234_routine_scheduling_with_lock_and_retry - Routine scheduling with lock and retry
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95
> Confidence: 90
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-08 13:29:14

# AI Context
- Summary: `crow schedule` installs routines (systemd user timers on Linux, Task Scheduler WakeToRun under WSL) with a shared `crow lock <name>` so two runs never overlap, and a delayed retry when a connector fails.
- Keywords: schedule, routines, timer, wsl, lock, retry, connector
- Use when: scheduling a routine or adding a lock.
- Skip when: the AFK queue loop.

# Problem
- Paul hand-built a Windows task for his 06:30 routine; two routines ran at once on 04/11; Graph 502 two nights in a row with no retry (§4.1). req_023 (draft) asks for jobs that survive lid closed.

# Scope
- In:
  - `crow schedule add|list|rm <name> --at|--every <cmd>`; backends: systemd user timer, WSL schtasks.
  - `crow lock <name> -- <cmd>`: lock file with pid, stale lock cleanup.
  - Retry policy per routine (`+30m, +60m`) on a failure exit code.
  - crow-retro timer migrated to it.
- Out:
  - Cloud routines.

# Acceptance criteria
- AC1: A routine added with `crow schedule` fires at its time on Linux and on WSL.
- AC2: A second start while locked exits with 'locked by <pid>'.
- AC3: A failed run is retried at +30 then +60 min, then reported.

# AC Traceability
- req_064_paul_s_feedback_and_a_modular_public_crow-AC -> This backlog slice. Proof: see AC1 to AC3 below.
- AC1 -> `bin/crow-routine add` (`crow schedule add`). Proof: Linux tested live on 2026-12-08 (receipt-probe timer fired every minute, receipts written); crow-retro, crow-toolwatch and crow-dealwatch `install-timer` now go through it. WSL: Task Scheduler XML with WakeToRun, StartWhenAvailable, IgnoreNew (`test_wsl_task_wakes_the_machine_and_weekdays_map`); not yet run on a WSL machine.
- AC2 -> `crow lock` and `crow-routine exec`. Proof: `test_lock_lets_one_holder_run_and_turns_the_second_away` (exit 75, 'locked by <pid>', lock free once the holder dies).
- AC3 -> retry policy per routine. Proof: `test_exec_retries_then_reports_the_final_failure` (systemd-run at +1800s then +3600s, final fail receipt, critical notification, `check` lists it as failed).

# Dependencies
- req_023 folded in.

# Links
- Request: req_064_paul_s_feedback_and_a_modular_public_crow.

# Priority
- Priority: Medium
- Rationale: Needed by both users' daily routines.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-08T12:29:00.460009+00:00 | claude | 2026-12-08-routines | routine scheduling + run receipts | succeeded |  | hub session, commit on main |
