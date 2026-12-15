## item_441_ops_timeline_live_loud_past_quiet - Ops timeline: live loud, past quiet, queued items shown ahead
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
- Summary: Ops timeline: live loud, past quiet, queued items shown ahead.
- Keywords: nest, desk, ops, queue, accounts, design
- Use when: Building this slice of the Desk and Ops design.
- Skip when: Other work.

# Problem
- The Ops timeline gives the past the same weight as live work and shows nothing queued.

# Scope
- In:
  - Full-width timeline in the T2 look (pick q9): live runs loud, finished runs quiet.
  - Queued items show ahead of now on the lane they will use (owner note on the queue pick).
  - Mockup and notes: vault `CR-0W/Research/desk-ops-visibility/notes.md`.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: Live and past runs differ at a glance in the gundam dark theme.
- AC2: Each queued item shows on the timeline at its expected start.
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
- Dependencies: After account lanes.

- 2026-12-15: skipped by lane d2. AC2 needs data that does not exist: queued missions carry no account and no expected start (only routines have `next`; they already show in the planned group). Needs a core/contract change (queue item account + expected start) or a decision to show only routines. The live/past styling (AC1) is a small CSS step once that is picked.
- Owner pick 2026-12-15 (decision session): add the planned account and expected start to queued items (item_453), not routines only. Queued items draw ahead of now on that account lane. Ready for a run once item_453 is on main; AC1 styling can go with it.
