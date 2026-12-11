## item_428_shared_reviewer_and_verifier_agents - Shared reviewer and verifier agents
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
- Summary: Shared reviewer and verifier agents.
- Keywords: workflow, agents, rules, roles
- Use when: Building this slice of the workflow audit.
- Skip when: Other work.

# Problem
- Reviewer and verifier agents exist only in archeotech-dotfiles (`qml-reviewer`, `visual-verifier`) and lambda (`mr-review`).

# Scope
- In:
  - Generic `.claude/agents` definitions in cr-0w built from those and the `review` skill, with `model:` set from the role cards, linked into repos the way lambda links `mr-review`.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: One personal repo runs each agent on a real diff.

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
