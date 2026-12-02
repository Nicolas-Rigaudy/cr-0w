## prod_010_crow_multi_agent_channel - Crow multi-agent channel
> Date: 2026-12-02
> Status: Proposed
> Related request: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`
> Related backlog: `item_333_agent_messages_never_stand_in_for_owner_approval`, `item_334_send_to_sessions_through_the_cdx_channel`, `item_335_agent_state_from_cdx_agents`, `item_336_run_signals_and_stalls_in_the_inbox`, `item_337_hub_session_as_the_supervisor_that_receives_events`, `item_338_hub_and_repo_sessions_talk_both_ways`, `item_339_hub_restarts_itself_through_cdx_automatic_handoff`
> Related task: `task_036_orchestrate_the_crow_multi_agent_channel`
> Related architecture: (none yet)
> Reminder: Update status, linked refs, scope, decisions, success signals, and open questions when you edit this doc.

# Overview
Crow drives sessions through terminal keystrokes and polls /proc and transcripts for state, so the hub learns about runs late and cannot talk to the sessions it opens. cdx 0.29 offers a session channel, hook-based agent state, run signals, a supervisor role and automatic handoff. This pass moves crow onto them and makes the hub a long-lived supervisor that receives events and directs the other agents, while owner approvals stay with the owner.

# Goals
- One reliable channel to every live session.
- Event-driven hub instead of polling.
- Runs ask for help mid-run.
- Hub and repo sessions cooperate without the owner relaying.
- A hub session that survives a full day.

# Non-goals
- Changes to cdx-manager itself (requests go to that repo).
- Unattended push, merge or mail: approvals stay owner-direct.
- Codex-specific remote paths beyond what cdx already handles.

# Scope and guardrails
- In: scaffolded request, product, backlog, orchestration task, validation, and handoff context.
- Out: unrelated workflow docs and implementation of generated tasks.

# Key product decisions
- Use structured input as the source of truth for generated docs.
- Keep generated write paths local and repo-bounded.

# Success signals
- Generated docs pass lint and audit without broad manual rewrites.
- Context-pack output can be handed to an implementation agent directly.

# References
- Product back-reference: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`
- Task back-reference: `task_036_orchestrate_the_crow_multi_agent_channel`
