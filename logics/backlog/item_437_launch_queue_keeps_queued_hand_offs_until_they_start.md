## item_437_launch_queue_keeps_queued_hand_offs_until_they_start - The launch queue keeps queued hand-offs until they start
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85
> Confidence: 80
> Progress: 100%
> Complexity: small
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: a hand-off queued because its checkout is busy is dropped from the launch queue without starting; it must stay until it starts, and a failure must keep its reason.
- Keywords: launch queue, crow-children, drain, cwd busy, hand-off
- Use when: changing bin/crow_children.py drain or enqueue.
- Skip when: core mission holds (req_087).

# Problem
- 2026-12-11: q-20261211-100203-6d67, q-20261211-100206-a473 and later q-20261211-101330-8fe7 were queued ("child ... already works in <repo>") and vanished from `crow-children queue` without starting. `drain` removes an entry whose rerun exits with any code other than QUEUED_EXIT and keeps no reason.

# Scope
- In:
  - Find the exit code the rerun returns while the checkout is still busy and treat it as still queued.
  - A removed entry is logged with its rc and stderr tail, and shows in Nest as failed with that reason.
  - The queue drains when a child is dropped or ends.
- Out:
  - Worktree per child (item_431).

# Acceptance criteria
- AC1: Two hand-offs queued behind a busy checkout both start, in order, once it frees.
- AC2: A queued hand-off that fails to launch leaves a logged reason visible in Nest.

# AC Traceability
- AC1: a re-run still refused by `admit` exits 75 and stays queued. The queue drains each core tick (`settle` → `crow-children drain`), so the queue entries start in order: the first one takes the tree when it frees, and the second waits for it. Test `test_queued_hand_offs_start_in_order_and_a_failure_keeps_its_reason`. A replay of a queued `crow handoff` under the core's environment, behind a busy checkout, exited 75 (2026-12-14).
- AC2: `crow_children.fail_queued` records a failed re-run as a failed, not live child keyed by the queue id. Its last event holds the rc and the stderr tail, and a child event carries it to the hub feed (Nest) and the supervisor. The drain JSON in the core log carries it as `why`. Same test.

# Notes
- 2026-12-11 the core log shows rc 1 for all three entries about a minute after they were queued. The drain threw away stderr, so the exact cause is lost. The 75 path works today, so the rc 1 came after admission or from the launch itself. The next failure now keeps its reason.
- The test fixture in `tests/test_crow_runs_mission.py` was missing `no_queue`. That broke 2 tests on main before this change.

# Links
- Request: `req_087_see_core_decisions_quota_blockers_and_a_fuller_queue` (Case 8)
