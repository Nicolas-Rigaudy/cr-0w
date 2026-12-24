## item_555_a_refused_start_stays_in_the_queue - A refused start stays in the queue
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 80%
> Progress: 0%
> Complexity: Low
> Theme: agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A queued start refused because the checkout is busy waits for its turn. One that fails for good leaves a visible failed row.
- Keywords: queue, cwd_busy, launch, dispatch, failed row, worktree
- Use when: changing how queued starts are handed to dispatch or retried.
- Skip when: the choice of what to start (autopilot matcher, item_527).

# Problem
- 2026-12-23 21:51: item_489 and item_532 were handed over while another run held the main checkout. Both failed with cwd_busy, left the queue, and no row told the owner.
- Starts of the same project from the main checkout can run only one at a time, even when each works in its own worktree.

# Scope
- In:
  - cwd_busy is a wait, like a full slot: the start stays queued in order and its row names the run it waits for.
  - A start that fails for good shows as a failed row with its cause and a Retry.
  - Look at whether a build run that works in its own worktree needs to hold the main checkout. Fix it if it is small, else record a follow-up item.
- Out:
  - Raising the number of runs at a time.
  - The --force option.

# Acceptance criteria
- AC1: Two queued starts of one project behind a running one start in order, one after the other, with none lost.
- AC2: A waiting start says what it waits for in `crow queue` and in Nest.
- AC3: A start that fails for good is a failed row with its cause, and Retry works.
- AC4: A waiting start of one project does not hold back another project.
- AC5: A core restart loses no waiting start and starts none twice.

# Decisions
- If item_532 already covers part of this, build only what is left and say so.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Related: item_525, item_527, item_532
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: work the owner ordered disappeared in silence.

# Notes
- Written from the owner's request of 2026-12-23.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-24T02:11:15.413403+00:00 | cdx | 1a5e1eb6912147ccb287f2baed85df61 | daily-item-555 | succeeded |  |  |

