## item_430_per_project_rule_fixes - Per-project rule fixes found by the audit
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 85%
> Confidence: 80%
> Progress: 0%
> Complexity: Low
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Per-project rule fixes found by the audit.
- Keywords: workflow, agents, rules, roles
- Use when: Building this slice of the workflow audit.
- Skip when: Other work.

# Problem
- Four repos carry rules that contradict the hub or never load.

# Scope
- In:
  - lambda: CLAUDE.md commit line becomes `type[SCOPE]: message` (diff shown, une MR, owner's OK on push).
  - lazytf: move or import the lowercase `.claude/claude.md` so it loads.
  - archeotech-dotfiles: owner q18 a, pushes to main allowed; relax its guard and align `local/prefs/work-repos.md`.
  - cr-0w: decide whether CLAUDE.md imports LOGICS.md.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: No contradiction left in the rule map.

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
- Dependencies: After 3 and 8.
