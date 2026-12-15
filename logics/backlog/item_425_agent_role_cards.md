## item_425_agent_role_cards - Role cards for the seven agent roles
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95%
> Confidence: 90%
> Progress: 50%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Role cards for the seven agent roles.
- Keywords: workflow, agents, rules, roles
- Use when: Building this slice of the workflow audit.
- Skip when: Other work.

# Problem
- Roles exist in practice (chief of staff, planner, builder, reviewer, designer, verifier, supervisor) but nothing states what each may do, must ask, or which model it runs on.

# Scope
- In:
  - `runbooks/agent-roles.md`, indexed in `runbooks/README.md`: may do, must ask, receives work from, reports to, default model (table in the audit note).
  - Codex sessions covered.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: Matches hub-routing, hub-events and the dispatch run kinds.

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
- Dependencies: After 3.
- 2026-12-15 build: branch `item-425-role-cards` (cut from main 508c490), not merged. Commit b9082e4 (runbook, index, brick, item).
  - `runbooks/agent-roles.md`: seven cards (runs as, may do, must ask, receives work from, reports to, default
    model), a Codex section and a check against hub-routing, hub-events, the run kinds (`RUN_KINDS`) and the mission
    kind files. Indexed in `runbooks/README.md`, listed in the core brick (`modules/core.yaml`).
  - Checked against code: supervisor default Sonnet (`CROW_SUPERVISOR_MODEL`), Butler default Opus
    (`CROW_BUTLER_MODEL`), mission kinds plan, research, design, review, review-fix, build on Opus; repair, write on Sonnet.
  - Tests: 1490 passed. Failing on main too (HEAD = main for code): three `test_write_flags_on_allowed_prefixes_ask`
    cases, `test_continuing_an_isolated_run_stays_in_its_sandbox`, `test_engine_names_match_nest_modules_ts`, and
    `test_every_piece_has_a_known_brick` (route `GET /api/autopilot` has no brick; the agent-roles part is fixed).
  - Remains: land on main; close after the merge. The Verifier card names generic verifier agents: no shared hub
    verifier agent exists yet (item for shared agents). AC6 of the request (routing passes each role's model) is
    out of this slice.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T21:24:16.227322+00:00 | cdx | 3aab62ff1e824fb8a48a43716fa8f1ef | item-425-role-cards | running |  |  |

