## item_424_rule_map_vault_note - Rule map: every hub rule, where it is enforced and who receives it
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
- Summary: Rule map: every hub rule, where it is enforced and who receives it.
- Keywords: workflow, agents, rules, roles
- Use when: Building this slice of the workflow audit.
- Skip when: Other work.

# Problem
- No single view says which rule reaches which agent and where it is enforced.

# Scope
- In:
  - Extend the vault note `CR-0W/Research/workflow-audit/Workflow audit.md` with one row per rule: source file, enforcement point (hook, guard, footer), roles that receive it.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: Every hard rule and autonomy row of the hub CLAUDE.md has a row.
- AC2: Each contradiction lists both sources.
- AC3: Feeds the policy file work (req_047, hub rules in `local/policy.yaml`).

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
- Dependencies: None.
