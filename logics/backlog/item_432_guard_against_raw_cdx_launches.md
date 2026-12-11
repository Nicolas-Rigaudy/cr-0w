## item_432_guard_against_raw_cdx_launches - Guard against raw cdx launches from crow sessions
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
