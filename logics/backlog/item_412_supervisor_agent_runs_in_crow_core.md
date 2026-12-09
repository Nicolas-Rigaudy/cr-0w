## item_412_supervisor_agent_runs_in_crow_core - Supervisor agent runs in crow-core
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: High
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-09 16:23:33

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: supervisor, agent, runs, crow, core
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- The supervisor is a terminal hub session today; when none is open, events wait.

# Scope
- In:
  - A long-lived claude -p agent run by crow-core, reusing the Butler manager (start, read, restart, context cap and fresh prompt).
  - Its own persona file and settings layer: reads anywhere, crow verbs, cdx send and cdx conversation to children, git identity, hook and worktree repair, Logics updates.
  - Denied: push, merge, mail, Teams, int/prod infra, any approval on the owner's behalf (item_333 guard).
  - Account picked by hub rank in accounts.yaml with fresh quota (item_342); moves account on limit.
  - Runs Mon-Fri 09-19 and whenever the owner is active in Nest; restarts itself near 120k with a hand-off note (moves item_339 here).
  - Persona is a short role prompt appended at start plus local/owner-prefs.md; no private memory, so a fresh restart keeps the same voice (Jarvis, nexus #4).
  - A crow-core restart waits until no supervisor turn and no launch is running, so it never cuts a turn or a pending approval (Ultron card lesson, owner pick 2026-12-09).
- Out:
  - Event delivery (next slice).
  - Any owner-facing chat persona.

# Acceptance criteria
- AC1: crow-core starts the supervisor in work hours and stops it outside them unless the owner is active.
- AC2: A push attempted by the supervisor is denied by its settings layer.
- AC3: Near 120k the supervisor restarts fresh from its own hand-off note.
- AC4: On a usage limit it restarts on the next hub-ranked account.
- AC5: A crow-core restart requested during a supervisor turn waits for the turn to end.

# AC Traceability
- request-AC2 -> This backlog slice. Proof: AC1: crow-core starts the supervisor in work hours and stops it outside them unless the owner is active.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_013_nest_supervisor_and_butler_split`
- Architecture decision(s): (none yet)
- Request: `req_086_nest_supervisor_butler_is_the_voice_a_headless_supervisor_agent_watches_the_work`
- Primary task(s): `task_043_orchestrate_the_nest_supervisor_and_butler_split`

# Priority
- Priority: High
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
