## item_445_autopilot_per_project - Autopilot per project fills free slots from Ready items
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
- Summary: Autopilot per project fills free slots from Ready items.
- Keywords: nest, desk, ops, queue, accounts, design
- Use when: Building this slice of the Desk and Ops design.
- Skip when: Other work.

# Problem
- Capacity sits idle when the owner is away (req_087 Case 4).

# Scope
- In:
  - Per project autopilot toggle (q8 C): core fills free slots from that project's Ready items, within account policy and the two background run cap.
  - Each start shows on the Desk as core's decision with the reason.
  - Mockup and notes: vault `CR-0W/Research/desk-ops-visibility/notes.md`.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: With autopilot on, a free slot and a Ready item, core starts the item on the next tick on an allowed account.
- AC2: Autopilot off starts nothing.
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
- Dependencies: After the Ready rail.
- 2026-12-15 Lane A run: skipped, blocked on the Ready rail (item_444), itself waiting on account lanes and the Start card.
