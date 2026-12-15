## item_443_start_card_centred_popup - Start card: a centred pop-up to launch work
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
- Summary: Start card: a centred pop-up to launch work.
- Keywords: nest, desk, ops, queue, accounts, design
- Use when: Building this slice of the Desk and Ops design.
- Skip when: Other work.

# Problem
- Launching work needs a raw command or a hand-off; the planning model (q8 A) asks for one Start sheet.

# Scope
- In:
  - Start opens a centred modal card, no side drawer (owner pick: card layout of launch B as a central pop-up).
  - The card offers the kinds of work with an expected start time per choice and a mini timeline showing where it lands.
  - Mockup and notes: vault `CR-0W/Research/desk-ops-visibility/notes.md`.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: Start opens a centred card on laptop and a full-screen card on the phone.
- AC2: Each choice shows its expected start and the mini timeline marks it.
- AC3: Zoom-checked screenshots on laptop and phone before showing the owner.

# AC Traceability
- request-AC4, AC5 -> This backlog slice.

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
- Dependencies: None.
- Skipped by the lane-d run 2026-12-15. Core has no API for the When choices (next free slot, tonight AFK, every day, autopilot) or their expected start, so the card needs core scheduling work beyond this item. It also overlaps the confirm sheet rework, which waits on an owner design pick. Next: split a core item for scheduled starts with expected times, then build the card.
- Owner pick 2026-12-15 (decision session): build the card now with two choices, Start now and Next free slot, each with its expected start and the mini timeline mark. Expected start and account come from core (item_453, build it first). Tonight and Every day come later from item_454, built in parallel; the card adds them when it lands. Ready for a run once item_453 is on main.
