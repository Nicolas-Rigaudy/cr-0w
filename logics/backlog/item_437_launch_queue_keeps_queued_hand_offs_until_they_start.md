## item_437_launch_queue_keeps_queued_hand_offs_until_they_start - The launch queue keeps queued hand-offs until they start
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 65
> Confidence: 60
> Progress: 0%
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

# Links
- Request: `req_087_see_core_decisions_quota_blockers_and_a_fuller_queue` (Case 8)
