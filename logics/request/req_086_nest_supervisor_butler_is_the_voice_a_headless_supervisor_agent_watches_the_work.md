## req_086_nest_supervisor_butler_is_the_voice_a_headless_supervisor_agent_watches_the_work - Nest supervisor: Butler is the voice, a headless supervisor agent watches the work
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 90%
> Confidence: 85%
> Complexity: High
> Theme: Agents
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.
> Indicators reviewed: 2026-12-09 16:07:39

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: nest, supervisor, butler, voice, headless, agent, watches, work
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Needs
- The owner works from Nest all the time. Nothing should depend on a terminal hub being open.
- Butler stays the owner's one voice: routing asks, relaying decisions, its own persona.
- A separate supervisor agent watches every child session and run, fixes what blocks them and sends only owner decisions to the owner.

# Context
- 2026-12-09: req_076 built the supervisor on the terminal hub through cdx vision. Butler is a claude -p process run by crow-core, not a cdx session, so the event feed cannot reach it.
- Owner decision 2026-12-09: no terminal hub as supervisor. Butler and the supervisor are two agents, as Jarvis splits supervisor and workers.
- Owner decision 2026-12-09: the supervisor runs in work hours (Mon-Fri 09-19) and whenever the owner is active in Nest, the hub-feed rule.
- No separate project-manager agent for now: planning stays with Butler and Logics.
- Owner picks 2026-12-09 after Jarvis's answers (nexus #4, #5): small asks are buttons in Butler's chat; Butler plus a sidebar of threads for the supervisor and each live child; the supervisor card uses the owner's droid with a plain status line.
- Replaces the open parts of item_345 and item_346; retargets item_337 and item_339. item_338 stays as the transport.

# Acceptance criteria
- AC1: Every repo session and background run is in one shared registry that Butler, the supervisor and Nest read.
- AC2: A supervisor agent runs in crow-core in work hours and while the owner is active, with its own persona and bounded rights.
- AC3: Each event (run finished, stall, signal, limit, review, sweep) is handled once by the supervisor, with no terminal hub open.
- AC4: A child blocked on a missing commit hook is unblocked with no owner message; a design question reaches the Nest Inbox naming the child and the pick goes back to it; a push request is refused and goes to the owner.
- AC5: Butler announces supervisor asks and can list and message children; it no longer watches runs.
- AC6: The Nest Desk shows the supervisor as idle, supervising N or needs you, with children, fix log and a chat.
- AC7: The terminal hub is a plain chat; runbooks and CLAUDE.md describe the supervisor.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Companion docs
- Product brief(s): `prod_013_nest_supervisor_and_butler_split`
- Architecture decision(s): (none yet)

# References
- logics/request/req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub.md
- logics/product/prod_010_crow_multi_agent_channel.md
- logics/backlog/item_337_hub_session_as_the_supervisor_that_receives_events.md
- logics/backlog/item_345_hub_unblocks_its_child_sessions_and_relays_only_owner_decisions.md
- logics/backlog/item_346_several_hub_chats_and_butler_share_one_supervisor.md
- logics/backlog/item_339_hub_restarts_itself_through_cdx_automatic_handoff.md
- tools/crow-core/butler_cmd.go
- tools/crow-core/internal/butler/butler.go
- tools/crow-core/internal/hubfeed/hubfeed.go
- runbooks/hub-events.md
- nexus/cards/jarvis.md (supervisor session pattern)

# Backlog
- `item_411_shared_registry_of_child_sessions_and_runs`
- `item_412_supervisor_agent_runs_in_crow_core`
- `item_413_events_go_to_the_supervisor_agent`
- `item_414_supervisor_unblocks_children_and_relays_only_owner_decisions`
- `item_415_butler_is_the_front_desk_for_the_supervisor`
- `item_416_supervisor_card_on_the_nest_desk`
- `item_417_terminal_hub_is_a_plain_chat`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
- 2026-12-16 roadmap driver (road_003 R1): stays open: waits on item_416.
