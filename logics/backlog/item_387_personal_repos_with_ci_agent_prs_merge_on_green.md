## item_387_personal_repos_with_ci_agent_prs_merge_on_green - Personal repos with CI: agent changes through PRs that merge on green
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 85
> Confidence: 80
> Progress: 0%
> Complexity: Medium
> Theme: automation
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Agents push personal repos straight to main with no review gate. Owner 2026-12-08: personal repos may auto-merge on green, and asked to move to branches.
- Keywords: personal, repos, branches, pr, auto-merge, ci
- Use when: building crow automation (research: vault CR-0W/Research/Automation research - Jarvis vs crow.md)
- Skip when: work outside crow automation

# Problem
- Agents push personal repos straight to main with no review gate. Owner 2026-12-08: personal repos may auto-merge on green, and asked to move to branches.

# Scope
- In:
  - repos with real CI on GitHub (obsidian-stacks, archeotech-shell, lazytf, cdx-manager): agent changes go on a branch, open a PR through the mr skill and its self-review gate, auto-merge when CI is green
  - branch protection requiring CI on those repos
  - the owner can still push main directly
  - other personal repos stay on main until they get a forge and real CI
  - sweep (item_385) reports red PRs and green ones not merged
- Out:
  - work repos: never merge (hard rule)
  - adding CI to repos without it

# Acceptance criteria
- AC1: on the four repos a dispatched run ends with a PR, not a push to main
- AC2: a green PR merges itself; a red one stays open and shows in the sweep
- AC3: CLAUDE.md autonomy table and dispatch runbook describe the split

# AC Traceability
- AC1 -> This backlog slice. Proof: AC1: on the four repos a dispatched run ends with a PR, not a push to main
- AC2 -> This backlog slice. Proof: AC2: a green PR merges itself; a red one stays open and shows in the sweep
- AC3 -> This backlog slice. Proof: AC3: CLAUDE.md autonomy table and dispatch runbook describe the split

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_012_daily_automation_in_nest`
- Architecture decision(s): (none yet)
- Request: `req_079_daily_automation_prepared_rituals_nest_buttons_push_watchers_evening_card`
- Primary task(s): `task_038_orchestrate_daily_automation_in_nest`

# Priority
- Priority: Medium
- Rationale: Gaps against Jarvis's automation (nexus #3), owner decisions 2026-12-08.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
