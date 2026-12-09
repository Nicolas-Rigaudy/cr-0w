## prod_013_nest_supervisor_and_butler_split - Nest supervisor and Butler split
> Date: 2026-12-09
> Status: Proposed
> Related request: `req_086_nest_supervisor_butler_is_the_voice_a_headless_supervisor_agent_watches_the_work`
> Related backlog: `item_411_shared_registry_of_child_sessions_and_runs`, `item_412_supervisor_agent_runs_in_crow_core`, `item_413_events_go_to_the_supervisor_agent`, `item_414_supervisor_unblocks_children_and_relays_only_owner_decisions`, `item_415_butler_is_the_front_desk_for_the_supervisor`, `item_416_supervisor_card_on_the_nest_desk`, `item_417_terminal_hub_is_a_plain_chat`
> Related task: `task_043_orchestrate_the_nest_supervisor_and_butler_split`
> Related architecture: (none yet)
> Reminder: Update status, linked refs, scope, decisions, success signals, and open questions when you edit this doc.
> Indicators reviewed: 2026-12-09 16:07:40

# Overview
Butler is the owner's voice in Nest; a headless supervisor agent in crow-core watches and unblocks all work.

# Goals
- The owner talks to Butler first in Nest; a sidebar opens a thread with the supervisor or any live child.
- Blocked children are unblocked without the owner.
- Only owner decisions reach the owner, as Nest Inbox items.

# Non-goals
- A project-manager or other extra agent roles.
- The supervisor approving push, merge, mail, Teams or int/prod.
- Two supervisors deciding on the same event.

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
- Product back-reference: `req_086_nest_supervisor_butler_is_the_voice_a_headless_supervisor_agent_watches_the_work`
- Task back-reference: `task_043_orchestrate_the_nest_supervisor_and_butler_split`
