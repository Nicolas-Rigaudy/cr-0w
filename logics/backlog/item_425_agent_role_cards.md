## item_425_agent_role_cards - Role cards for the seven agent roles
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 85%
> Confidence: 80%
> Progress: 0%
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
