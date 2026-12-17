## item_467_butler_relay_keeps_the_session_owner_authorization_for_the_guard - Butler relay keeps the session owner authorization for the guard
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A butler relay of the owner's quoted words keeps a session's existing owner authorization in force for crow-hub-guard and crow_approval; it never adds one.
- Keywords: butler, relay, keeps, session, owner, authorization, guard
- Use when: changing crow-hub-guard or crow_approval.py rules for agent messages.
- Skip when: supervisor messaging (item_466).

# Problem
- Once the latest message in a session is an agent message, bin/crow-hub-guard and bin/crow_approval.py ask the owner for every commit or push, even when the session start prompt is the owner's own words authorizing pushes on a personal repo.

# Scope
- In:
  - A butler relay keeps the session's existing owner authorization in force. It never adds a new one.
  - Supervisor and crow-core messages carry none.
  - Work repos, merge to a work main, mail, Teams and int/prod stay owner-only.
  - Update the hard rule text in CLAUDE.md and runbooks/hub-events.md.
- Out:
  - Any new authorization source.

# Acceptance criteria
- AC1: Personal repo, start prompt authorizes push, latest message a butler relay: push passes.
- AC2: Same with a supervisor or crow-core message: the guard asks.
- AC3: Work repo push and merge, mail, Teams, int/prod: the guard asks in every case.
- AC4: pytest for each case; rule text updated.

# AC Traceability
- AC1 -> this slice.
- AC2 -> this slice.
- AC3 -> this slice.
- AC4 -> this slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Owner ask, lets the owner steer sessions through butler (road_003 R2b).

# Notes
- Asked by the owner on 2026-12-17 through the hub.
- 2026-12-17 driver pick: a personal push or merge stays free when the latest sender is the owner or `butler`; after `crow`, `crow-core:*`, the supervisor or a project label the guard asks, personal repo or not (tighter than before, per AC2). Landed with tests per AC in tests/test_crow_approval.py.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
