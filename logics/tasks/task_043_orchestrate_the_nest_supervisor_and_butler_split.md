## task_043_orchestrate_the_nest_supervisor_and_butler_split - Orchestrate the Nest supervisor and Butler split
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: Implementation delivery
> Reminder: Update status/understanding/confidence/progress and linked request/backlog references when you edit this doc.

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: orchestrate, nest, supervisor, butler, split
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Context
- Orchestrate the scaffolded request chain and keep sibling implementation slices linked.

# Plan
- [ ] 1. 1. Shared registry of child sessions and runs.
- [ ] 2. 2. Supervisor agent runs in crow-core (needs 1).
- [ ] 3. 3. Events go to the supervisor agent (needs 2).
- [ ] 4. 4. Supervisor unblocks children and relays only owner decisions (needs 1, 3).
- [ ] 5. 5. Butler is the front desk for the supervisor (needs 1, 4).
- [ ] 6. 6. Supervisor card on the Nest Desk: mockups after 2, build after 3.
- [ ] 7. 7. Terminal hub is a plain chat (needs 3, 4).
- [ ] 8. Each step runs in a fresh session from its backlog doc.
- [ ] ADR 009 checkpoint: update affected Logics docs during each meaningful wave and leave the repo commit-ready.
- [ ] Keep commit creation under operator control; do not force one commit per micro-step.
- [ ] GATE: do not close until lint, audit, and scaffold validation pass.

# Backlog
- `item_411_shared_registry_of_child_sessions_and_runs`
- `item_412_supervisor_agent_runs_in_crow_core`
- `item_413_events_go_to_the_supervisor_agent`
- `item_414_supervisor_unblocks_children_and_relays_only_owner_decisions`
- `item_415_butler_is_the_front_desk_for_the_supervisor`
- `item_416_supervisor_card_on_the_nest_desk`
- `item_417_terminal_hub_is_a_plain_chat`

# Definition of Done (DoD)
- [ ] Generated request, product, backlog, and task docs are present.
- [ ] Context-pack handoff is available when requested.
- [ ] Validation passes.
- [ ] Meaningful waves followed ADR 009: affected docs updated and the repo left commit-ready without automatic commits.

# AC Traceability
- request-AC1 -> `item_411_shared_registry_of_child_sessions_and_runs`. Proof deferred to slice closeout.
- request-AC2 -> `item_412_supervisor_agent_runs_in_crow_core`. Proof deferred to slice closeout.
- request-AC3 -> `item_413_events_go_to_the_supervisor_agent`. Proof deferred to slice closeout.
- request-AC4 -> `item_414_supervisor_unblocks_children_and_relays_only_owner_decisions`. Proof deferred to slice closeout.
- request-AC5 -> `item_415_butler_is_the_front_desk_for_the_supervisor`. Proof deferred to slice closeout.
- request-AC6 -> `item_416_supervisor_card_on_the_nest_desk`. Proof deferred to slice closeout.
- request-AC7 -> `item_417_terminal_hub_is_a_plain_chat`. Proof deferred to slice closeout.

# Validation
- (no validation recorded yet)

# Report
- Not started.

# Links
- Request: `req_086_nest_supervisor_butler_is_the_voice_a_headless_supervisor_agent_watches_the_work`
- Product brief(s): `prod_013_nest_supervisor_and_butler_split`
- Architecture decision(s): (none yet)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
- 2026-12-16 roadmap driver (road_003 R1): stays open: waits on item_416.
