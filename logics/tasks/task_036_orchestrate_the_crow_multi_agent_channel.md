## task_036_orchestrate_the_crow_multi_agent_channel - Orchestrate the crow multi-agent channel
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 95%
> Confidence: 90%
> Progress: 75%
> Complexity: Medium
> Theme: Implementation delivery
> Reminder: Update status/understanding/confidence/progress and linked request/backlog references when you edit this doc.
> Indicators reviewed: 2026-12-09 15:08:19

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: orchestrate, crow, multi, agent, channel
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Context
- Orchestrate the scaffolded request chain and keep sibling implementation slices linked.

# Plan
- [x] 1. 1. Agent messages never stand in for owner approval (guardrail first).
- [ ] 2. 2. Send to sessions through the cdx channel.
- [x] 3. 3. Agent state from cdx agents.
- [x] 4. 4. Run signals and stalls in the inbox.
- [x] 5. 5. Hub session as the supervisor that receives events (needs 1, 2, 3).
- [x] 6. 6. Hub and repo sessions talk both ways (needs 1, 2).
- [ ] 7. 7. Hub restarts itself through cdx automatic handoff.
- [x] 8. Hub picks inline work, a supervised repo session or a background run (item_344, needs 4).
- [ ] 9. (moved to req_086 / item_414) Hub unblocks its child sessions and relays only owner decisions (item_345, needs 5, 6).
- [x] 5b. Supervisor sweep every 30 min in work hours feeds the hub (item_385, needs item_384 and 5).
- [ ] 10. (moved to req_086 / items 411, 413, 415) Several hub chats and Butler share one supervisor (item_346, needs 5, 9).
- [ ] 8. Each step runs in a fresh session from its backlog doc.
- [ ] ADR 009 checkpoint: update affected Logics docs during each meaningful wave and leave the repo commit-ready.
- [ ] Keep commit creation under operator control; do not force one commit per micro-step.
- [ ] GATE: do not close until lint, audit, and scaffold validation pass.

# Backlog
- `item_333_agent_messages_never_stand_in_for_owner_approval`
- `item_334_send_to_sessions_through_the_cdx_channel`
- `item_335_agent_state_from_cdx_agents`
- `item_336_run_signals_and_stalls_in_the_inbox`
- `item_337_hub_session_as_the_supervisor_that_receives_events`
- `item_338_hub_and_repo_sessions_talk_both_ways`
- `item_339_hub_restarts_itself_through_cdx_automatic_handoff`
- `item_342_account_picks_trust_only_fresh_quota`
- `item_344_hub_picks_inline_work_a_supervised_repo_session_or_a_background_run`
- `item_345_hub_unblocks_its_child_sessions_and_relays_only_owner_decisions`
- `item_346_several_hub_chats_and_butler_share_one_supervisor`
- `item_385_supervisor_sweep_every_30_minutes_in_work_hours`

# Definition of Done (DoD)
- [ ] Generated request, product, backlog, and task docs are present.
- [ ] Context-pack handoff is available when requested.
- [ ] Validation passes.
- [ ] Meaningful waves followed ADR 009: affected docs updated and the repo left commit-ready without automatic commits.

# AC Traceability
- request-AC4 -> `item_333_agent_messages_never_stand_in_for_owner_approval`. Proof: implemented in 920b2c0; validated with `python -m pytest -q tests/test_crow_approval.py`.
- request-AC1 -> `item_334_send_to_sessions_through_the_cdx_channel`. Proof deferred to slice closeout.
- request-AC2 -> `item_335_agent_state_from_cdx_agents`. Proof: implemented in 6c007e4 and 7278434; validated with `python -m pytest -q tests/test_cdx_agent_state.py` and `go test ./...` in crow-deck and crow-core.
- request-AC3 -> `item_336_run_signals_and_stalls_in_the_inbox`. Proof deferred to slice closeout.
- request-AC5 -> `item_337_hub_session_as_the_supervisor_that_receives_events`. Proof deferred to slice closeout. Built on branch `item-337-supervisor` (unmerged): crow-core hub-feed + cdx vision at hub launch; evidence in item_337 AC Traceability.
- request-AC6 -> `item_338_hub_and_repo_sessions_talk_both_ways`. Proof deferred to slice closeout.
- request-AC7 -> `item_339_hub_restarts_itself_through_cdx_automatic_handoff`. Proof deferred to slice closeout.
- request-AC2 -> `item_342_account_picks_trust_only_fresh_quota`. Proof deferred to slice closeout.
- request-AC8 -> `item_344_hub_picks_inline_work_a_supervised_repo_session_or_a_background_run`. Proof: implemented in cb1586d (`crow route`, dispatch refuses owner-gated prompts); validated with `python -m pytest -q tests/test_crow_route.py`.

# Validation
- (no validation recorded yet)

# Report
- Not started.

# Links
- Request: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`
- Product brief(s): `prod_010_crow_multi_agent_channel`
- Architecture decision(s): (none yet)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Audit 2026-12-08
- Progress set to 25%. Built: items 333,334,335 Done (920b2c0, 5f4c2b6). Left: items 336-339, 342, 344-346, 385 Ready/unbuilt
