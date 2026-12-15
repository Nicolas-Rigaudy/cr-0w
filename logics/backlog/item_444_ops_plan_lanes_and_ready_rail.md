## item_444_ops_plan_lanes_and_ready_rail - Ops plan lanes with Plan work and the Ready rail
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 80%
> Progress: 0%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Ops plan lanes with Plan work and the Ready rail.
- Keywords: nest, desk, ops, queue, accounts, design
- Use when: Building this slice of the Desk and Ops design.
- Skip when: Other work.

# Problem
- Free slots go unused while Ready items wait in other projects (req_087 Case 4).

# Scope
- In:
  - Plan lanes on the Ops timeline (q8 B): a + Plan work action and a Ready rail of Ready items across projects to drag onto free slots.
  - Mockup and notes: vault `CR-0W/Research/desk-ops-visibility/notes.md`.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: The Ready rail lists Ready items from every registered project.
- AC2: Placing one on a free slot queues it on that account.
- AC3: Zoom-checked screenshots on laptop and phone before showing the owner.

# AC Traceability
- request-AC4 -> This backlog slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_087_see_core_decisions_quota_blockers_and_a_fuller_queue
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Owner picks 2026-12-11 on the Desk and Ops design.

# Notes
- Dependencies: After account lanes and the Start card.
- 2026-12-15 Lane A run: skipped, blocked on its dependencies. Account lanes (item_440) and the Start card (item_443) are not built yet. Building the rail first would invent both, plus a core way to queue a backlog item on one account.
- Owner pick 2026-12-15 (decision session): both ways. On the laptop a Ready item drags onto an account lane at a free slot; a click (laptop and phone) opens the Start card prefilled with the item, its account and expected start. Queueing on one account uses dispatch with an account (1b08b4d). Ready for a run after the Start card (item_443) lands.
