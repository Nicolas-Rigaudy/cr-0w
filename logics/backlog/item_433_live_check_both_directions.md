## item_433_live_check_both_directions - Live check of hub-to-repo and repo-to-hub links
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
- Summary: Live check of hub-to-repo and repo-to-hub links.
- Keywords: workflow, agents, rules, roles
- Use when: Building this slice of the workflow audit.
- Skip when: Other work.

# Problem
- The links were read from code and runbooks, not observed end to end.

# Scope
- In:
  - Follow `runbooks/live-claude-session-test.md`: one supervised handoff and one background dispatch in personal repos; observe the handoff note, footer and `[crow]` message going down, crow-talk and crow-signal coming up.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: Both directions logged in the audit vault note.
- AC2: Each break becomes a bug item.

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
- Dependencies: After 6, 8 and 11.
