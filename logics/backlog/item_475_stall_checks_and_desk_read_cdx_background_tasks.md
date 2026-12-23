## item_475_stall_checks_and_desk_read_cdx_background_tasks - Stall checks and the Desk read cdx background_tasks
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 90%
> Complexity: Low
> Theme: tooling
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-23 22:04:30

# AI Context
- Summary: crow finds a session's background work with a transcript regex. cdx now lists background tasks and subagents in its JSON.
- Keywords: background_tasks, subagents, stall, watchdog, crow-runs, Desk, conversation json, cdx agents, category robustness-security
- Use when: changing how crow-runs decides working or stalled, or how the Desk lists a session's children.
- Skip when: Desk layout work outside session detail.

# Problem
- `bin/crow-runs` detects open background commands with a regex over the transcript (`BG_START`, `bg_open`). Its watchdog kills a run whose transcript stays idle.
- A run that only waits on background subagents writes nothing to its transcript. It can read idle and get killed.
- cdx 0.29.4 to 0.29.6 and 0.30.0 add `background_tasks` to the conversation and agents JSON, background subagents included. crow reads none of it (no hit in bin/ or tools/).

# Scope
- In:
  - S1 `crow-runs` reads `background_tasks` for the "working" state and the stall guard. The regex stays as a fallback for a cdx without the field.
  - S2 The watchdog never kills a run with a running background task.
  - S3 Session and run detail in the Desk list background tasks: kind, label, running time.
- Out:
  - Stopping single subagents from the Desk.
  - Changing stall thresholds.

# Acceptance criteria
- AC1: A run waiting only on a background subagent reads working and is not killed.
- AC2: With an older cdx row (no field), behaviour is unchanged.
- AC3: Desk session detail shows each background task with its running time.

# AC Traceability
- AC1 -> S1, S2. Proof: crow-runs test with a fixture row carrying `background_tasks`.
- AC2 -> S1. Proof: existing stall tests pass.
- AC3 -> S3. Proof: Nest fixture and a dark-theme shot.
- request-AC2 -> this item. Proof: AC1 to AC3.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_089_adopt_tool_updates_nov_dec_2026`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Category: robustness-security
- Size: S
- Rationale: A false stall kill loses a run's work. The field also replaces a fragile regex.

# Notes
- Source: vault CR-0W/Tool updates/2026-12-07 (cdx 0.29.4, 0.29.5) and 2026-12-18 cdx (0.29.6, 0.30.0), adoption row 3.
- The supervisor and Butler can read the same field instead of a transcript. This saves tokens on stall triage.
- Built 2026-12-23 on branch `desk-background-tasks`, not merged. Close it once the branch is on main.
- Source is `cdx conversation` per session, cached per transcript version. `cdx agents` keeps one row per account and misses the others.
- The transcript scan stays beside the cdx list: cdx does not list a command moved to the background on its timeout, nor a resumed agent.
- A running monitor holds off the watchdog and shows in the Desk. It does not make a session at its prompt read working.
- A failed cdx call never kills: the watchdog skips the run until the next poll. Valid JSON without the field keeps the old behaviour.
- A hung background task now holds a run until its `--timeout`.
- The list is in the Overview tab of the Desk detail. A session opens on Transcript.
- AC1, AC2 proof: `tests/test_crow_runs_background.py`. AC3 proof: `tools/nest/scripts/desk-tasks-shots.mjs` (gundam dark, laptop and phone).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-23T19:10:59.519398+00:00 | cdx | 78614eaf57dd4dbbb8c93f4c3a651974 | now-item-475 | succeeded |  |  |

