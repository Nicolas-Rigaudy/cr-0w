## item_431_base_only_runs_share_the_checkout - Runs that only use the cr-0w checkout as a base do not block other cr-0w work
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
- Summary: Runs that only use the cr-0w checkout as a base do not block other cr-0w work.
- Keywords: workflow, agents, rules, roles
- Use when: Building this slice of the workflow audit.
- Skip when: Other work.

# Problem
- The weekly slides run failed with `cwd_busy` two seconds after the workflow-audit mission run took the cr-0w checkout (req_087 Case 5). The weekly writes only to the vault and `local/state/`; the busy check in `bin/crow-runs` exempts read-only review runs only. Mission plan runs take the main checkout although their brief names a worktree.

# Scope
- In:
  - A run kind declares `checkout: shared` (weekly, mgmt-weekly, brief, rollups); `cwd_busy` skips it like a review run.
  - A guard refuses a commit from a shared-checkout run.
  - Mission plan runs start in their own worktree (`<repo>.wt/<mission id>`), as the brief states.
  - The queue log keeps the refusal reason.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: A weekly run starts while a mission or build run holds the cr-0w checkout.
- AC2: A shared run that tries to commit is refused.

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
- Dependencies: None.
