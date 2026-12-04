## item_373_idle_sessions_get_their_own_desk_group_done_only_when_the_session_closes - Idle sessions get their own Desk group, Done only when the session closes
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A session waiting at its prompt shows in a new Idle group on the Desk, not in Done.
- Keywords: idle, sessions, get, own, desk, group, done, only, session, closes
- Use when: changing how crow-core maps session states to work states or how the Desk groups them.
- Skip when: the session's own transcript or chat view.

# Problem
- crow-core maps every session idle at its prompt to work state done (internal/work/work.go). Sessions still mid-task show in Done too early (owner, 04/12).
- Owner pick 04/12: a new Idle group between Moving and Done. Done only when the session has closed.
- Owner rule 02/12 stays: idle at the prompt is not an ask. A session with an open Inbox ask already shows in Needs you (f9efac0).

# Scope
- In:
  - contract: a work state `idle`, ranked between sleeping/queued and done (contract/work.go WorkRank).
  - work.go: session idle/done at its prompt -> `idle`; a closed session leaves the feed as today.
  - Nest: UiState `idle`, a Desk pane "Idle" between Moving and Done (deskPanes.ts), glyph, order and mission mapping (work.ts AS_MISSION), hero scene treats idle like a quiet session.
  - Tests in Go and vitest, a desk headless check with an idle session.
- Out:
  - detecting a closing reply in the transcript (later, if Idle grows too long).
  - Inbox changes (item_374).

# Acceptance criteria
- AC1: A session idle at its prompt shows in the Idle pane, never in Done.
- AC2: A session with an open Inbox ask still shows in Needs you.
- AC3: A closed session leaves Idle; Done keeps runs, MRs and missions as today.
- AC4: Phone and laptop Desk both show the Idle group; every theme renders it.
- AC5: Go and Nest tests pass; the desk check screenshots are reviewed zoomed in.

# AC Traceability
- AC1 -> this item. Proof: pending build.
- AC2 -> this item. Proof: pending build.
- AC3 -> this item. Proof: pending build.
- AC4 -> this item. Proof: pending build.
- AC5 -> this item. Proof: pending build.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Owner feedback 04/12: "a lot of sessions have been going to done before they're actually done".

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

