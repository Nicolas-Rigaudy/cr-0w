## item_413_events_go_to_the_supervisor_agent - Events go to the supervisor agent
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95%
> Confidence: 90%
> Progress: 90%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-10 10:47:19
> Owner: crow

# AI Context
- Summary: crow-core hub-feed hands each event to the supervisor agent in process, with cdx vision as the fallback; launch admission queues children on full accounts.
- Keywords: events, supervisor, agent, hub-feed, launch admission, launch queue
- Use when: changing how crow-core events reach a consumer, or how child launches are admitted.
- Skip when: changing what the supervisor does with an event (item_414).

# Branch
- `item-413-events` (worktree `cr-0w.wt/item-413-events`). Not on main yet: this item stays In progress until it lands.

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
- AC1 -> 0abbefb. Proof: `TestSupervisorTakesEventWithoutHub` (hubfeed) and `TestFeedDeliversToTheSupervisorOnce` (supervisor) in `go test ./...`.
- AC2 -> 0abbefb. Proof: `TestSupervisorDownFallsBackToVision`; `TestConcurrentPassesSendOnce` and `TestStandalonePassYieldsToServe` keep one consumer.
- AC3 -> 0abbefb. Proof: `TestEventWaitsForSupervisorStart` and `TestFeedDeliversToTheSupervisorOnce`.
- AC4 -> 068ace9. Proof: `test_admission_refuses_past_two_live_or_75_pct`, `test_a_full_account_queues_the_dispatch`, `test_handoff_on_a_full_account_queues`, `test_drain_keeps_refused_launches_and_drops_the_rest` (pytest); `TestLaunchDrainSkipsWhileOneRuns` (Go).
- Playbook and child events -> a1c5024. Proof: runbooks/hub-events.md, supervisor persona, `crow-children event` allowed in `TestSupervisorSettingsDenyPush`.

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
| 2026-12-10T09:48:39.029790+00:00 | cdx | d457711e26dd4635881651d95b8a024b | item_413 events to supervisor | succeeded |  |  |

