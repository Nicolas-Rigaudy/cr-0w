## item_280_core_missions_pick_an_account_by_dispatch_policy - Core missions pick an account by dispatch policy
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Complexity: Low
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-07 10:14:08

# AI Context
- Summary: The core tick started plan mission nest-desk-bugs on an account outside the dispatch policy. Mission account choice must follow the same policy as crow dispatch.
- Keywords: core, tick, mission, account, policy
- Use when: choosing the account for a mission run.
- Skip when: interactive sessions.

# Problem
- Tick 2026-11-25 10:26: run 33329c47 started on an account outside the dispatch policy (`account_class: personal`).
- The tick picks by data class (work/personal), not by the dispatch policy that `crow dispatch` uses.

# Scope
- In:
  - The tick reads the same allowed-account list as `crow dispatch` (cdx `--policy`, `local/accounts.yaml` fallback).
  - No allowed account with quota: the mission stays queued with the reason shown.
- Out:
  - Quota failover rules.

# Acceptance criteria
- AC1: With the current config every mission starts on the dispatch account.
- AC2: An account outside the policy is never picked (go test).
- AC3: A held mission shows why in Nest and `crow mission show`.

# Links
- Request: `req_068_a_full_work_day_from_nest_without_a_terminal`.

# Priority
- Priority: Medium
- Rationale: quota and identity rule.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# AC Traceability
- AC1 -> `crow-runs dispatch <project> --mission ... --dry-run` picks the rank-1 account for the hub (personal) and a work project, by scope rank; the tick passes no account (`pick_account` in bin/crow-runs).
- AC2 -> `TestDispatchNamesNoAccount` (go), `test_account_outside_the_policy_is_a_coded_refusal` and `test_no_free_allowed_account_is_a_coded_refusal` (tests/test_crow_runs_mission.py).
- AC3 -> `TestTickRefusedDispatchKeepsTheReason`: a refusal is a `dispatch_refused` incident, projected as `Mission.held` (schema), shown by `crow mission show` (`held` line) and as the queued work row's `why` in Nest.

# Notes
- Run 33329c47 (2026-11-25) got the rank-2 account from crow-runs' own pick, before the scope ranks put the default first (2026-11-26). The tick never chose an account: it hands the pick to crow-runs, which already reads cdx `--policy` with the accounts.yaml fallback.
- What changed: refusals (`crow-accounts require`, no free allowed account) are a coded `no_allowed_account` JSON error instead of plain text, and the tick keeps the reason on the record, once per new reason, cleared by the next state move.
- `--failover` stays as is (out of scope); cdx moves only to accounts its policy allows.
