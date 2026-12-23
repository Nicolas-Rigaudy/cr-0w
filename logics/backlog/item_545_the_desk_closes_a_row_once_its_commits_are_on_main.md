## item_545_the_desk_closes_a_row_once_its_commits_are_on_main - The Desk closes a row once its commits are on main
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 80%
> Progress: 100%
> Complexity: Medium
> Theme: butler
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Close a Desk row when its work is on main, however it landed.
- Keywords: desk, landing, main, row
- Use when: building this fix.
- Skip when: the work is another part of `req_094`.

# Problem
- Rows stay on the Desk after the work is landed by hand.

# Scope
- In:
  - A finished row closes once its branch commits are on main, by commit or by equal patch (`git cherry`).
  - The closed row shows in done with the landing commit.
- Out:
  - Work repos where the MR is not merged.

# Acceptance criteria
- AC1: A branch landed by hand leaves the open panes.
- AC2: A branch with one commit missing from main stays.

# AC Traceability
- AC1 -> this item. Proof: `test_on_main_after_a_fast_forward_by_hand`, `test_on_main_after_a_merge_commit_names_the_merge`, `test_on_main_by_equal_patch_with_worktree_and_branch_gone` (tests/test_crow_runs_unshipped.py), `TestRunOnMainCloses` (internal/work). Live 2026-12-23: run 2cf64f48 (archeotech-shell), landed by hand at 08:47, reads "landed on main as b4d4732a" and its row is closed.
- AC2 -> this item. Proof: `test_one_commit_missing_from_main_is_not_on_main`, `TestRunOnMainCloses`. Live 2026-12-23: the row of run d5c82d61 stayed open while its branch was off main, and closed once it landed as d3f92815.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_094_butler_fixes_after_the_22_december_review`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Fix 8 of 12. Linked to `item_530`.

# Notes
- Source: vault `CR-0W/Research/2026-12-22 Butler review.md`. Read the matching problem and fix before building.
- Files: `tools/crow-core` work rows (`work.go`).

- Built on branch `mission/night-545`, not on main yet. `crow-runs` stores the commit a run ended on (`end_sha`) and serves `on_main`; `work.go` closes the row whatever way the run ended.
- A run that ended before this is live has no `end_sha` and keeps its old row until it leaves the 24h window.
- On main means the remote main when the repo has one. A rebase that changed a patch to solve a conflict is not an equal patch: a budget, limit or failed run landed that way stays until dismissed.

# Dependencies
- (none)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T22:33:18.952752+00:00 | cdx | 3191508261d8445e926964fdc0e34ae0 | night-545 | succeeded |  |  |
