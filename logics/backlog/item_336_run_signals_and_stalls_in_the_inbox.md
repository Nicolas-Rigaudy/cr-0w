## item_336_run_signals_and_stalls_in_the_inbox - Run signals and stalls in the inbox
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 100%
> Confidence: 95%
> Progress: 100%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-02 11:25:54

# AI Context
- Summary: runs send blocked/question/warning signals through `bin/crow-signal`; crow-runs stores them and crow-core shows them as inbox rows; cdx stall flags drive the stalled/slow line.
- Keywords: run, signals, stalls, inbox
- Use when: changing how a run reports a blocker or how stuck runs are flagged.
- Skip when: answering a signal back into the run (out of scope).

# Problem
- A dispatched run can only park at the end; a blocker found halfway waits until the run stops, and stuck runs are not flagged.

# Scope
- In:
  - Dispatch and mission prompts explain `$CDX_SIGNAL_FILE` and when to use blocked, question and warning.
  - crow-core polls `cdx run-signals --since` for running runs and writes inbox items.
  - `stalled` and `stall_reason` from `cdx runs --json` show in crow runs and Nest dispatch rows.
  - cdx stall detection replaces CR-0W's own stuck-run heuristics (no activity, or over 3x the usual duration for the kind, lock waits excluded). The old heuristic stays only as a fallback when cdx does not answer. Alerts carry cdx's reason.
  - Signals show with their time on the mission card next to the last activity.
- Out:
  - Answering a signal into the running run (needs remote control for headless runs; later).

# Acceptance criteria
- A scratch mission writing a question signal shows an inbox item within one poll while the run continues.
- A forced idle run shows as stalled with its reason.
- A long but active run is not flagged as stuck (Jarvis had a false stall alert before switching, M-1221).

# AC Traceability
- request-AC3 -> This backlog slice. Proof: run 982fb80e sent a question at 11:44:52Z and a warning at 11:44:53Z (the run continued); `crow-runs signals --sweep` stored both and `crow-core inbox list` showed them (needs-input/blocking and fyi).
- AC2 (forced idle) -> run c56bab4f frozen with SIGSTOP: cdx gave stalled/no_activity and `crow runs` rendered "stalled: no activity for 1 min"; the run finished after SIGCONT.
- AC3 (long active run) -> `stall_of` counts cdx no_activity for Claude only when the transcript is idle too; `tests/test_run_signals.py::test_cdx_no_activity_needs_an_idle_transcript_for_claude`. duration_exceeded shows as "slow" and never kills.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_010_crow_multi_agent_channel`
- Architecture decision(s): (none yet)
- Request: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`
- Primary task(s): `task_036_orchestrate_the_crow_multi_agent_channel`

# Priority
- Priority: Medium
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-09T13:00:00+01:00 | hub session | inline | Run signals and stalls | succeeded |  | crow-signal, crow-runs signals store, crow-core signal inbox rows, stall_of, Nest SGNL rows; go/py/vitest pass |
