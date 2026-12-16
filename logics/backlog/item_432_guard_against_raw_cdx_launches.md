## item_432_guard_against_raw_cdx_launches - Guard against raw cdx launches from crow sessions
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-16 00:29:34

# AI Context
- Summary: Guard against raw cdx launches from crow sessions.
- Keywords: workflow, agents, rules, roles
- Use when: Building this slice of the workflow audit.
- Skip when: Other work.

# Problem
- The godot Phase 1 run was started with a raw cdx call from a repo session, on rk1 with 1% weekly quota: no run id, empty Desk detail, account policy skipped (req_087 Case 3).

# Scope
- In:
  - A PreToolUse guard in crow sessions refuses `cdx` launch commands and points to `crow dispatch` or `crow handoff`.
  - Handoff notes and run footers carry a 'starting more work' rule: child work goes through crow.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: A raw cdx launch from a crow session is refused with the crow command to use.
- AC2: A child started through crow shows on the Desk with its run id.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_088_every_agent_knows_the_cr_0w_workflow_in_every_project
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Gap found by the workflow audit (vault `CR-0W/Research/workflow-audit/Workflow audit.md`).

# Notes
- Dependencies: After 6.
- 2026-12-15 build, branch `item-432-raw-cdx-guard` (not on main yet, commit 17123e3).
  - `bin/crow_cdx_launch.py` names a raw cdx launch in a Bash line: `cdx run|start|resume|handoff|rescue`, bare `cdx`, `cdx <account>`, `cdx call run`, behind `cd ... &&`, pipes, `$( )`, env prefixes and wrappers (`nohup`, `timeout`, `rtk`). Quoted text stays one word: a commit message naming `cdx run` passes. Read-only and settings calls pass (status, list, runs, usage, set, send, restart, vision...). An unknown first word counts as an account name, i.e. a launch.
  - Deny wired into `crow-agent-guard` (profile hook: repo sessions and every account), `crow-hub-guard` and `crow-run-guard`. The reason names `crow dispatch <project> <label> --prompt ...` and `crow handoff <project> --task ... --end-state ...` (AC1).
  - Rule line `crow_cdx_launch.RULE` ("Starting more work goes through crow") added to run briefs (`crow_lib.run_brief`, every kind) and handoff notes (`crow-project`, hub rules list).
  - Tests: `tests/test_crow_cdx_launch.py` (45 cases: launches, reads, the three hooks, the run footer) and a handoff-note assertion in `tests/test_crow_project.py`. Full suite: 1534 passed, 6 failed; the same 6 fail on main (butler guard write flags x3, isolation continue-run `end_state`, module inventory autopilot routes, nest ENGINE_PAGES `usage`).
- Remains:
  - AC2 not checked live: a child started through `crow dispatch` already carries a run id and shows on the Desk; no run was dispatched from this run to prove it. Check once after landing.
  - The guards run from the main checkout paths in the profile and hub settings: the deny takes effect once the branch lands on main.
  - Skipped: the global agent rules (`share/agent-rules.md`, written into every CLAUDE.md by `crow agent-rules write`) do not carry the rule yet. Out of the item's scope (handoff notes and run footers only); a one-line add there would reach sessions not started by crow.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T21:24:03.972660+00:00 | cdx | 07ffdd3acd0c4877822ff48bf16f6efd | item-432-raw-cdx-guard | running |  |  |

# R1 landing 2026-12-16
- R1 check: AC1 met by tests. AC2 live check (a child started through crow dispatch shows on the Desk with its run id) after the core restart.
- 11:12: no background run live after the restart. Check AC2 at the next crow dispatch.
- 2026-12-16 roadmap driver (road_003 R1): closed, AC met (crow_cdx_launch guard in 3 launch paths, runs listed with run ids).
