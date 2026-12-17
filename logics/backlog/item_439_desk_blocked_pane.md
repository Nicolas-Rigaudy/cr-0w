## item_439_desk_blocked_pane - Desk Blocked pane shows core's reasons and reset times
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85%
> Confidence: 80%
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Desk Blocked pane shows core's reasons and reset times.
- Keywords: nest, desk, ops, queue, accounts, design
- Use when: Building this slice of the Desk and Ops design.
- Skip when: Other work.

# Problem
- Held or refused missions and dispatches, and sessions or runs cut by a limit, sit as working or nowhere (req_087 Cases 1, 2, 5).

# Scope
- In:
  - Add a Blocked pane on the Desk (pick q6 B): each row names core's reason (held, refused, limit, cwd busy) and the time it can start.
  - A session or run stopped by a limit moves to Blocked with the reset time, never Moving.
  - Mockup and notes: vault `CR-0W/Research/desk-ops-visibility/notes.md`.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: A held mission shows in Blocked with the reason and start time from the core tick.
- AC2: A limit-cut session shows as blocked with its reset time.
- AC3: Zoom-checked screenshots on laptop and phone before showing the owner.

# AC Traceability
- request-AC1, AC3 -> This backlog slice.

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
- Skipped 2026-12-15 (day run): the run guard refuses landing on main, and a Nest build would stay unlanded and unrebuilt. Needs a run that can land, plus laptop and phone zoom shots.
- Dependencies: None.
- Skipped 2026-12-15 (afternoon run): needs a core tick reason/start-time feed plus laptop and phone zoom shots, and Playwright has no browser in the run (AC3 cannot be met). Left Ready for a run or session with a browser.
- Built 2026-12-16 on branch item-439-blocked-pane (not on main yet): pane, core limit fix, tests, shots in Research/desk-blocked-pane.
- Pick: Blocked is the second pane after Needs you; gundam pane codes renumbered P-01 to P-06.
- Pick: start times come from the ops forecast (GET /api/state/ops) the Desk now reads; no new core route.
- Pick: a held mission or launch with no expected_start shows its reason alone; the row adds no time.
- Pick: a launch reads as a run only when titled "run launch", else a session (OpsQueued carries no launch kind).
- Pick: a launch reason "HH:MM reset" reads "usage limit", the reset time shows from expected_start.
- Pick: phone pane tabs sit on two rows of three so the six labels and counts fit at 390px.
- Open: the Ops queue draws launch rows with the afk glyph, and the phone Now tab "Next" can name a held mission.
- 2026-12-17 landed on main (39452cae) after review fixes 519c8fde: a limited run with an open question stays in Needs you; held missions and refused launches carry state sleeping (no starts_at special case, ready for the Queued pane); core OpsQueued gains `launch_kind`; the Ops phone "Next" skips held missions. AC3 shots in vault Research/desk-blocked-pane. Follow-up nits: Desk reads the whole ops payload for the queue; the no-feed limited fallback says "paused" where Go says "usage limit".
