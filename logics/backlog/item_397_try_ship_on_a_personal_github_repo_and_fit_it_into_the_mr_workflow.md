## item_397_try_ship_on_a_personal_github_repo_and_fit_it_into_the_mr_workflow - Try /ship on a personal GitHub repo and fit it into the MR workflow
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 50%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Owner tries the built-in /ship command on a personal GitHub repo and crow decides if it fits the MR workflow.
- Keywords: try, ship, personal, github, repo, fit, workflow
- Use when: Next personal PR on GitHub.
- Skip when: Work repos (GitLab; /ship is GitHub only).

# Problem
- /ship commits, pushes, opens a PR and watches it. Only the owner can type it. Unknown: how it fits the mr skill (template, title check, reviewer) and per-push OK rules.

# Scope
- In:
  - Owner types /ship on a personal repo PR (e.g. one from item_387).
  - Compare with the mr skill: template, title validation, assignee, review gate.
  - Write the outcome in runbooks (use /ship for personal GitHub, mr skill elsewhere, or not at all).
- Out:
  - GitLab work repos.
  - Changing the push autonomy rules.

# Acceptance criteria
- AC1: One real /ship run on a personal repo.
- AC2: Runbook or mr skill states when to use /ship.

# AC Traceability
- AC1 -> owner check. Proof: (pending)
- AC2 -> owner check. Proof: `runbooks/ship-command.md` (provisional rule + trial checklist), pointer in `skills/mr/SKILL.md` step 4, branch `item-397-ship-runbook`.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Created 2026-12-08 from the open-threads cleanup.
- 2026-12-15 background run: AC2 drafted on branch `item-397-ship-runbook` (not on main). The rule stays provisional until the trial.
- Skipped AC1: only the owner can type /ship, and a run never pushes. Next step: the owner follows the trial checklist in `runbooks/ship-command.md` on a personal GitHub repo, then the runbook gets the result.
- Leftover: an empty worktree `cr-0w.wt/item-397-ship` (branch `item-397-ship`, at main) from this run; the run guard blocked its removal. Remove it with `git worktree remove ../cr-0w.wt/item-397-ship` and `git branch -D item-397-ship`.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T19:36:58.200012+00:00 | cdx | 68a03ff296844a2d82a97692d54d7709 | autopilot-item_397_try_ship_on_a_personal_github_repo_and_fit_it_into_the_mr_workflow | succeeded |  |  |

