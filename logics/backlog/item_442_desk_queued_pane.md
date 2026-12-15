## item_442_desk_queued_pane - Desk Queued pane lists the launch queue with why each item waits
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
- Summary: Desk Queued pane lists the launch queue with why each item waits.
- Keywords: nest, desk, ops, queue, accounts, design
- Use when: Building this slice of the Desk and Ops design.
- Skip when: Other work.

# Problem
- The queue is invisible: hand-offs vanished and waits have no reason (req_087 Cases 4, 5, 8).

# Scope
- In:
  - Fill the existing Desk Queued pane with the launch queue (pick C): each row says why it waits (no slot, account out, cwd busy) and when it starts.
  - Optional later: a Queue chip on every screen (owner found option B interesting, not picked).
  - Mockup and notes: vault `CR-0W/Research/desk-ops-visibility/notes.md`.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: Every queued item shows on the Desk with its wait reason.
- AC2: An item that leaves the queue without starting stays visible with the reason.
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
- Skipped 2026-12-15 (day run): same as the Blocked pane; build it after the Blocked pane lands so both share deskPanes.ts.
- Dependencies: None.
- Skipped 2026-12-15 (afternoon run): needs a core tick reason/start-time feed plus laptop and phone zoom shots, and Playwright has no browser in the run (AC3 cannot be met). Left Ready for a run or session with a browser.
