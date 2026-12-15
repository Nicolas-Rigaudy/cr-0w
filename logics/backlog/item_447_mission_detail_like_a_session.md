## item_447_mission_detail_like_a_session - Mission detail looks like any session, with a message box
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Mission detail looks like any session, with a message box.
- Keywords: nest, desk, ops, queue, accounts, design
- Use when: Building this slice of the Desk and Ops design.
- Skip when: Other work.

# Problem
- The mission detail looks unlike a session: a terminal in a tiny box and no message box (req_087 Case 7).

# Scope
- In:
  - Mission detail uses the same layout as a session (pick A, owner: no custom look): the transcript as chat at full pane size and the usual message box.
  - A pending question shows as the usual ask card with Open boards and Answer here.
  - Mockup and notes: vault `CR-0W/Research/desk-ops-visibility/notes.md`.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: A mission's detail matches a session's layout, apart from the kind label.
- AC2: A message typed there reaches the mission (note for its next run).
- AC3: Zoom-checked screenshots on laptop and phone before showing the owner.

# AC Traceability
- request-AC6 -> This backlog slice.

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
- Landed on main in 1dd026e (2026-12-15).
- AC1: Desk opens a mission on Transcript, inner Chat|Log header, Log shows the mission runs. Footer chat actions hidden like a session.
- AC2: crow-core `POST /api/missions/{id}/note` appends to `<mission>/notes.md`. The brief and the resume note list them under "Owner notes". Refused on done, failed or cancelled missions. Nest sends from the chat box when no ask is open.
- Ask card: Open boards (or Open in Inbox) and Answer here.
- AC3: shots in vault `CR-0W/Research/desk-ops-visibility/item447-shots/` (laptop, phone list and open detail, gundam dark), zoom-checked.
- Core restart needed to serve the note endpoint: `bin/crow core restart`.
