## item_554_a_landing_waits_out_a_briefly_dirty_main_checkout - A landing waits out a briefly dirty main checkout
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 80%
> Progress: 90%
> Complexity: Low
> Theme: agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A landing stopped by uncommitted files in the main checkout tries again by itself for a short time before it asks the owner.
- Keywords: land, main-dirty, run record, retry, land stage
- Use when: changing what a landing does when the main checkout holds uncommitted files.
- Skip when: conflicts, red checks and blocking reviews: they still ask at once.

# Problem
- 2026-12-23 22:05:33: the landing of item_475 stopped at main-dirty because its item file held an uncommitted run record. The record was committed at 22:05:43. The landing never tried again and asked the owner.

# Scope
- In:
  - The main-dirty stop stays in the stage and is tried again at the next core ticks, for a bounded time.
  - The row says that it waits, for which files, and until when.
  - When the time is over it asks, with the files named, as today.
  - The run record that the dispatcher writes in an item file never leaves the main checkout dirty: it is committed by its writer at once, or kept out of that file.
- Out:
  - A landing that commits, stashes or undoes files in the main checkout.
  - Retries for any other step.

# Acceptance criteria
- AC1: A landing that meets a dirty file which is clean again within the window lands with no tap and no second review.
- AC2: Files still dirty after the window give the present ask, once.
- AC3: Uncommitted files in the main checkout are never changed by the landing.
- AC4: A conflict, a red check or a blocking review asks at once.
- AC5: The keep button of Desk (item_499) stops the wait. A core restart does not lose it.
- AC6: After a run of an item starts and ends, `git status` of the main checkout shows no change made by its run record, and a commit made for it does not stop the next landing as unpushed work.

# Decisions
- The window is a setting with a default of 15 minutes. Adjust it if the code suggests a better value, and say why.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Related: item_529, item_550, item_552
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: the owner was asked for a problem that solved itself in ten seconds.

# Notes
- Written from the owner's request of 2026-12-23.
- Built on branch `item-554-dirty-wait` (2026-12-23). It closes once its commits are on main.
- Window: 15 minutes from the first stop, `dirty_wait_minutes` in `local/land.json`. The end time is saved with the branch, so a restart or a changed setting does not move it.
- Land taps wait the same way. A waiting tap lets the other branches of its project pass.
- Run records: a run started in the main checkout writes no row there. Its final row is committed in the worktree where it committed. When it has none, the row is in the run ledger only. A commit on main during a landing could make main diverge from the remote, which is why main gets no commit.
- Commits on main that hold only Executions rows no longer count as unpushed work.
- Not covered: a dirty file that ends as an ordinary unpushed commit on main still asks for unpushed work (rule of item_552).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-24T10:32:56.112352+00:00 | cdx | 9b7ae922373a477497c367beb207073c | rebase-item-554 | succeeded |  |  |
| 2026-12-24T00:07:43.702844+00:00 | cdx | 525f56600faf49258cd3789a252a73a0 | repair-item-554 | succeeded |  |  |
| 2026-12-23T22:39:19.003908+00:00 | cdx | 82a73db726a64fcba6d770bfdb3cbd35 | now-item-554 | succeeded |  |  |

