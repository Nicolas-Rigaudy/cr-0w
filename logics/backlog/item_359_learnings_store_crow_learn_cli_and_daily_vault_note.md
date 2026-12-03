## item_359_learnings_store_crow_learn_cli_and_daily_vault_note - Learnings store, crow learn CLI and daily vault note
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: learning loop
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: learnings, store, crow, learn, cli, daily, vault, note
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- Learnings are scattered (retro reports, proposals.md, nexus) and the owner has no daily view.

# Scope
- In:
  - jsonl store and item schema (id, date, source, tier, size, status, target files, evidence link, applied commit)
  - `crow learn add|list|show|approve|reject|revert`; revert undoes the applied commit for that item
  - render Learnings/<date>.md in the vault, read back check boxes
  - migrate open proposals.md lines, retire the file
  - runbook + index entry
- Out:
  - Nest/deck views
  - retro and nexus producers

# Acceptance criteria
- AC1: add, list, approve, reject and revert work on a fixture store
- AC2: the rendered note matches the store and ticked boxes come back as approvals
- AC6: proposals.md open items appear in the store

# AC Traceability
- request-AC1 -> This backlog slice. Proof: AC1: add, list, approve, reject and revert work on a fixture store
- request-AC2 -> This backlog slice. Proof: AC2: the rendered note matches the store and ticked boxes come back as approvals
- request-AC6 -> This backlog slice. Proof: AC6: proposals.md open items appear in the store

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_011_daily_learnings_review`
- Architecture decision(s): (none yet)
- Request: `req_078_daily_learnings_review_approve_what_crow_learns_then_plan_and_launch_it`
- Primary task(s): `task_037_orchestrate_the_daily_learnings_review`

# Priority
- Priority: High
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

