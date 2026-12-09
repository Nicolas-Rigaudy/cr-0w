## item_413_events_go_to_the_supervisor_agent - Events go to the supervisor agent
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-09 16:23:33

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: events, supervisor, agent
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- hub-feed sends events to the cdx vision target, a terminal session.

# Scope
- In:
  - hub-feed hands each event to the supervisor agent in process; cdx vision only when the supervisor is down.
  - Exactly one consumer per event; the queue is kept while no consumer is up.
  - runbooks/hub-events.md triage table becomes the supervisor's playbook.
  - The model only wakes on events: crow-core scripts do the watching (stall, finished, limit, missing receipt), as Jarvis's scheduled scripts do for Vision (nexus #3, #4).
  - A message to a child carries no work by itself: every instruction updates the child's registry entry (last event), so nothing is tracked only in a chat (nexus #4).
  - Launch admission before any child starts: at most two live children per account, none started past 75% of the account's 5h window; refused launches queue (Ultron card, owner pick 2026-12-09).
- Out:
  - What the supervisor does with an event (unblock slice).

# Acceptance criteria
- AC1: With no terminal hub open, a finished scratch run produces one event in the supervisor.
- AC2: With the supervisor down and a vision target set, the event goes to vision once.
- AC3: With neither up, the event waits and is delivered once when the supervisor starts.
- AC4: A launch on an account with two live children, or past 75% of its 5h window, queues instead of starting.

# AC Traceability
- request-AC3 -> This backlog slice. Proof: AC1: With no terminal hub open, a finished scratch run produces one event in the supervisor.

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
