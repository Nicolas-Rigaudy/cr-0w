## item_376_idle_sessions_move_to_done - Idle sessions move to Done by a Done button, after wrap or 4h idle
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: An idle session leaves the Idle pane for Done by a Done button (closes it), after /wrap, or after 4h idle; closed sessions stay in Done for a day.
- Keywords: idle, sessions, done, button, wrap, closed, desk
- Use when: changing how the Desk files live sessions as idle or done.
- Skip when: work on runs, missions or MRs.

# Problem
- Idle sessions (item_373) piled up in the Idle pane with no way to file them as finished, and a closed session vanished from the Desk.

# Scope
- In:
  - Done button on an idle session row: closes the session.
  - Work feed: an idle session whose last prompt is /wrap, or idle 4h+, is done while it stays open.
  - Core keeps closed sessions in Done for 24h, across restarts (state/work/closed-sessions.json).
- Out:
  - drag and drop between panes.

# Acceptance criteria
- AC1: An idle session shows a primary Done action that closes it.
- AC2: An idle session after /wrap is done ("wrapped, still open").
- AC3: An idle session past 4h is done ("idle 4h+, still open"); a working one never is.
- AC4: A closed session stays in Done for 24h, survives a core restart, and returns live if its pid shows again.
- AC5: Go tests and vitest pass.

# AC Traceability
- AC1 -> Desk.tsx finish/rowAct. Proof: Desk.test.tsx "offers Done first on an idle session".
- AC2, AC3 -> work.go IdleDone. Proof: TestWrappedOrLongIdleSessionIsDone.
- AC4 -> api/closed.go. Proof: TestClosedSessionsStayDoneForADay, TestClosedSessionBackInScanIsLive.
- AC5 -> go test ./... and npx vitest run.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (none, owner ask in hub session 2026-12-07; follows item_373)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-07T10:56:36.707442+00:00 | crow-hub | 2026-12-07-idle-done |  | succeeded |  |  |

