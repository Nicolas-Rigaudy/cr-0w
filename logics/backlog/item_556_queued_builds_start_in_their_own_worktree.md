## item_556_queued_builds_start_in_their_own_worktree - Queued builds start in their own worktree
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 70%
> Progress: 0%
> Complexity: Medium
> Theme: agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A build start from the queue runs in its own worktree, so it no longer holds the main checkout.
- Keywords: queue, worktree, checkout, dispatch, parallel builds
- Use when: changing where a queued start of a Logics item runs.
- Skip when: the wait for a busy checkout itself (item_555).

# Problem
- A queued start of a Logics item runs from the main checkout, then makes its own worktree. The run holds the main checkout all along, and the next start of the project waits for it.
- Autopilot already passes `--worktree` to `crow-runs dispatch`. Manual starts of the queue do not.

# Scope
- In:
  - A queued start with a Logics ref on a git project passes `--worktree`, as autopilot does.
  - Check what a run finds missing there: the untracked `local/` folder, `node_modules`, the run record written in the item.
  - Check that the land stage and the unlanded-work guard read the new branch name.
- Out:
  - The number of runs at a time.
  - Prompt starts and folder projects.

# Acceptance criteria
- AC1: Two queued builds of one project run at the same time when two slots are free.
- AC2: Neither holds the main checkout.
- AC3: A finished build lands as it does today.
- AC4: A retry goes back to the same worktree.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Related: item_555, item_527
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: builds of one project go one after the other today; none is lost.

# Notes
- Follow-up of `item_555_a_refused_start_stays_in_the_queue`, 2026-12-24. Left out there: it changes the branch names and the landing.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

