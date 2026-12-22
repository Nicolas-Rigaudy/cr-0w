## item_434_model_per_role_in_routing - Model per role in routing, then measured
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 85%
> Confidence: 80%
> Progress: 50%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 15:28:43

# AI Context
- Summary: Model per role in routing, then measured.
- Keywords: workflow, agents, rules, roles
- Use when: Building this slice of the workflow audit.
- Skip when: Other work.

# Problem
- Model choice exists for background runs only (run kinds). Supervised sessions, subagents and the hub pick it by hand.

# Scope
- In:
  - `crow route` and `crow handoff` print and pass the role's default model (`--model` exact id, as dispatch does).
  - After two weeks, compare Sonnet builder and reviewer runs against Opus ones from the run logs: rounds per item, owner corrections, cost.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: The route line names the model.
- AC2: The comparison lands in the audit vault note with the counts and what was counted.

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
- Priority: Medium
- Rationale: Gap found by the workflow audit (vault `CR-0W/Research/workflow-audit/Workflow audit.md`).

# Notes
- Dependencies: After 4.
- 2026-12-15 AC1 built on branch `item-434-model-per-role`, commit d2a1c65f (not on main yet: stays In progress).
  - `crow_route.role_model` picks the role and its default model per route; `decide` returns `role`, `kind`, `model`
    (exact id) and the line names them: `Route: background run in deck on item_900, builder (kind build) on
    claude-opus-5-5: ...`. Background runs take the dispatch kind's model (`share/kinds/`, build with profile mech = Sonnet), missions
    the kind file's model, sessions the reviewer, designer or builder card.
  - `crow handoff` without `--model` asks `crow-route --route session` and passes `--model <exact id>`; it prints
    `crow: hand-off as <role> on <id>`. A Codex account gets no default model.
  - Role cards come from runbooks/agent-roles.md on branch `item-425-role-cards` (not on main); the table lives in
    `crow_route.py` and runbooks/hub-routing.md. Verifier and supervisor are not routes and are left out.
  - Mech detection is a keyword heuristic (rename, wire, flag, cleanup, recordings; debug, bug, design keep Opus).
  - Tests: tests/test_crow_route.py and tests/test_crow_launch_pick.py pass. Full suite: 6 failures that also fail
    on main (butler guard prefixes x3, isolation continue, module inventory `/api/autopilot`, nest settings names).
- AC2 not done: the two-week comparison of Sonnet vs Opus builder and reviewer runs needs two weeks of run logs
  from now (from 2026-12-29). Remains: land AC1 on main, then run the comparison into the audit vault note.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T21:41:47.144360+00:00 | cdx | 4d21f3718a504d529604020018f3adf0 | item-434-model-per-role | running |  |  |

# R1 landing 2026-12-16
- R1 check: AC2 comparison is due from 2026-12-29. Stays In progress.
- 2026-12-16 roadmap driver (road_003 R1): stays open: the model comparison is due from 2026-12-29.
