## item_507_a_session_waiting_on_its_own_agent_shows_as_working - A session waiting on its own agent shows as working
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90
> Confidence: 85
> Progress: 100%
> Complexity: Low
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Read a session as working while an agent or command it launched still runs, and keep its name after a relaunch.
- Keywords: session, waiting, own, agent, shows, working
- Use when: changing how live session state is decided
- Skip when: run state, or a session stopped on a limit

# Problem
- Owner, 2026-12-22: "shared kit is not idle it's working so means you're not getting info well, bug here".
- Seen live at 15:19:43: session 0f02c2f1 (rk1) had its round 4 review agent writing 24 s earlier. `crow-runs json` gave `state: idle`, `subagents_active: 1`, `state_source: cdx`.
- Cause 1, `bin/crow-runs` live agents (about line 1587): cdx's Stop hook records `done` when a turn ends. The cdx record wins over `/proc` and the transcript, then `done` becomes `idle`. The `bg_open` check sits in a later branch, so it never runs for a session with a cdx record.
- Cause 2, `BG_START` (line 1263) matches background shell commands only. An agent launch says "Async agent launched successfully ... agentId: <id>", so `bg_open` was 0.
- Effect: Desk, Ops and the butler read the session as idle at its prompt. `work.go:246` can also file it as done after 4 h.
- Name: the relaunched session shows as "Recover work in workspace...", from its recovery prompt. The owner knows it as the shared kit session.

# Scope
- In:
  - Count a background agent as open until its task notification, in `open_background`.
  - A session whose cdx state is `done`, or `waiting` with reason `idle_prompt`, reads `working` while `bg_open` is above 0. A real prompt, a failure and a usage limit keep their state.
  - The row says what it waits on, e.g. "waiting on its own agent".
  - A relaunched session keeps the name of the session it continues.
- Out:
  - Changing the cdx hooks.

# Acceptance criteria
- AC1: A transcript with an agent launched and no end notification gives `bg_open` 1, then 0 once the notification is queued (test).
- AC2: A session with a cdx `done` record and one open agent or background command reads `working`; with none open it reads `idle` (test).
- AC3: A session with a pending prompt, a failure or a limit keeps that state with an agent open (test).
- AC4: Desk and Ops show that session as working (core test).
- AC5: A relaunched session shows the title of the one it continues (test).
- AC6: Merged to main.

# AC Traceability
- owner ask -> AC1, AC2, AC3, AC4, AC5. Proof: tests and the live row. Live 2026-12-23: 00:03 the row read working, waiting on its own agent; 00:04 working, waiting on 3 of its own commands.
- AC6 -> this item. Proof: on main in d9c9714c.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (none, owner ask in hub session 2026-12-22; follows item_373 and item_376)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: The owner and the butler act on this state.

# Notes
- 2026-12-22: cause read in the code and seen on the live session. No code changed yet.
- 2026-12-22: built on branch `mission/night-507`. AC1 to AC5 have tests; the transcript of 0f02c2f1 replayed at 14:19:43Z gives one open agent and its title resolves to the shared kit session.
- Also covered: an agent resumed by a message counts as open again, a stopped task closes, and a task of an earlier process of the same conversation is ignored.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T22:49:38.189368+00:00 | cdx | 288113bf0e604ba4b7346f6cb8534c27 | night-507 | succeeded |  |  |
