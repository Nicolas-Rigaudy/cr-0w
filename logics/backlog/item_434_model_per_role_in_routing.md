## item_434_model_per_role_in_routing - Model per role in routing, then measured
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 85%
> Confidence: 80%
> Progress: 10%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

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

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T21:41:47.144360+00:00 | cdx | 4d21f3718a504d529604020018f3adf0 | item-434-model-per-role | running |  |  |

