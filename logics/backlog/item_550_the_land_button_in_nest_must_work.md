## item_550_the_land_button_in_nest_must_work - The Land button in Nest must work
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95%
> Confidence: 90%
> Progress: 95%
> Complexity: High
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A tap on Land is always taken: it lands, waits for its turn, or says in plain words what the owner must do.
- Keywords: land, nest, desk, inbox, queue, land stage, worktree, fast-forward, dirty checkout
- Use when: working on the owner's Land tap, the land stage or the landing rows of Nest.
- Skip when: the work is about pushing or opening MRs of work repos.

# Problem
Seen on 2026-12-22 and 2026-12-23:
- A tap while another landing runs is refused and lost. The same goes for a tap while a core restart waits.
- A run started in the main checkout is recorded on `main`, although its commits are on a branch in a worktree. Its Land would land the wrong work.
- Main moved during the checks. The landing stopped with "cannot fast-forward" after minutes of checks.
- Any uncommitted file in the main checkout blocks every landing.
- Reviews of the automatic landing sit in the launch queue behind a full account while another allowed account has room.

# Scope
- In:
  - The owner's tap as an entry of the land stage (`land-stage.json`), landed in tap order.
  - The branch that holds a run's commits, read once from its transcript.
  - Retries when main moves, and a file by file check of the main checkout.
  - The row states in Desk and the Inbox.
- Out:
  - A second queue.
  - The account choice of a queued review: branch `mission/night-526` has it.

# Acceptance criteria
- AC1: A tap during another landing of the project, a repair or a waiting core restart is accepted. The row says what it waits for, by name. It lands by itself in tap order, also after a core restart.
- AC2: The row and Land use the branch that holds the run's commits. When it cannot be told, the row says why and offers no Land.
- AC3: When main moves during a landing, core rebases and checks again, 4 tries at most. A real conflict still goes to the repair run.
- AC4: Uncommitted files the landing does not change neither block it nor get committed or lost. A file in the way stops it before main moves, and the row names the file and the next step.
- AC5: A review without a named account goes to an allowed account with room.

# AC Traceability
- AC1 -> `internal/land/taps.go`, `internal/api/land.go`. Proof: `TestLandRunQueuesBehindTheLandingUnderWay`, `TestLandRunWaitsForTheRestart`, `TestLandRunWaitsForARepair`, `taps_test.go`, row states in `Desk.test.tsx` and `Inbox.land.test.tsx`.
- AC2 -> `bin/crow_run_branch.py`, `run_shipping` in `bin/crow-runs`. Proof: `tests/test_crow_run_branch.py`, `TestTheRunsBranchIsTheOneThatLands`.
- AC3 -> `internal/land/land.go`. Proof: `TestMainMovedDuringTheChecksIsRetried`, `TestMainMovingEveryTimeStops`, `TestATappedConflictIsRepairedThenLands`.
- AC4 -> `inWay` and `blocked` in `internal/land/taps.go`. Proof: `TestDirtyFilesTheLandingDoesNotTouchStayAsTheyAre`, `TestFilesInTheWayStopTheLanding`, `TestAFileEditedDuringTheChecksStopsBeforeThePush`.
- AC5 -> not in this branch. `roomy_pick` on `mission/night-526` does it. This item closes only once that branch is on main too.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_094_butler_fixes_after_the_22_december_review`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Land is a daily action of the owner.

# Notes
- Branch: `mission/fix-land-button`, not landed. Checked by tests and on past runs read only. No live tap yet.
- Builds on the owner's Land tap (`item_499`), the run record rule (`item_509`), the repair run (`item_529`), the restart hold (`item_542`), the landing errors and step (`item_543`). `item_549` is the Desk detail of an away session and does not overlap.
- After landing: rebuild and restart crow-core, rebuild Nest.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

