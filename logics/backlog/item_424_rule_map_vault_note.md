## item_424_rule_map_vault_note - Rule map: every hub rule, where it is enforced and who receives it
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Owner: cdx-run
> Indicators reviewed: 2026-12-16 00:29:35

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
- Branch: `item-424-rule-map` (cut from main at 508c490b). Commits: 135f2f60 (rule map notes), plus this commit-id note. Not on main: the item stays In progress until the branch lands.
- Built 2026-12-15: section "Rule map (2026-12-15)" appended to the vault note `CR-0W/Research/workflow-audit/Workflow audit.md`. Existing content untouched.
- AC1: 9 hard-rule rows (H1 to H9, the 8 hard rules plus the Registered projects guard rule) and 11 autonomy rows (A1 to A11), each with source files, enforcement point and roles.
- AC2: 5 contradictions (C1 to C5), each with both sources. C1 commit format exception (hub CLAUDE.md vs share/agent-rules.md) and C2 MR creation in work repos (autonomy table vs bin/crow-prompt and the Builder role card) need an owner call.
- AC3: a "For the policy file (req_047)" paragraph lists the text-only rows (H4, H7, A1, A3, A5, A6, A8, A9, A10) as candidates for `local/policy.yaml`.
- Unmerged dependencies: role names and the A4/A5 role wording come from branch item-425-role-cards; the H8 session model from branch item-434-model-per-role. Guards were read on main.
- Skipped: C5 (archeotech-dotfiles push guard) was not rechecked in its repo; the handoff note content was taken from the audit, not re-read in `bin/crow`; whether the supervisor loads the hub CLAUDE.md was not checked.
- Remaining: land this branch, then item-425-role-cards; the owner decides C1 and C2; then fix the hub CLAUDE.md wording.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T21:51:40.215437+00:00 | cdx | 9c030445e3ee4b9ba3f5ead025bce5c1 | item-424-rule-map | running |  |  |

# R1 landing 2026-12-16
- Closed: AC1 to AC3 met per the notes. Branch merged by 0bc8d340. Follow-ups (C1, C2, item_425) stay with the owner.
