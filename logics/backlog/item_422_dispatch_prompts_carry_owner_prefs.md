## item_422_dispatch_prompts_carry_owner_prefs - Background run prompts carry the owner-prefs path
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 95%
> Progress: 100%
> Complexity: Low
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Background run prompts carry the owner-prefs path.
- Keywords: workflow, agents, rules, roles
- Use when: Building this slice of the workflow audit.
- Skip when: Other work.

# Problem
- Background run prompts lack the owner-prefs path; a run never reads the owner's repeated corrections.

# Scope
- In:
  - Add the owner-prefs path and the matching `local/prefs/` topic file to `crow_lib.run_brief`.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: The footer test shows the prefs line.
- AC2: Existing tests pass.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.
- AC1 -> `crow_lib.prefs_rule` adds the owner-prefs line (absolute path from the data home, then the matching `local/prefs/` topic file) to every run brief, before the agent-message rule. Proof: `tests/test_crow_run_tokens.py::test_run_brief_names_the_owner_prefs`.
- AC2 -> run-brief, approval, signal, mission and headless tests pass.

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
- Dependencies: None. Runs first.
- The line is left out when the data home has no `local/owner-prefs.md` (a fresh install). The topic file is named by owner-prefs itself, so the engine keeps no topic map.
