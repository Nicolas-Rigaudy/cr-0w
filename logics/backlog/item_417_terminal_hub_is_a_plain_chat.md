## item_417_terminal_hub_is_a_plain_chat - Terminal hub is a plain chat
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Low
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: terminal, hub, plain, chat
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- CLAUDE.md, runbooks and crow hub launch still make the terminal hub the supervisor.

# Scope
- In:
  - crow hub no longer sets itself as the cdx vision holder; vision points at the supervisor fallback only.
  - CLAUDE.md, runbooks/hub-events.md, runbooks/hub-routing.md and dispatch runbooks describe Butler plus supervisor.
  - Close or withdraw item_345, item_346 and the hub-restart part of item_339 with a pointer to this chain.
- Out:
  - Removing the terminal hub.

# Acceptance criteria
- AC1: A terminal hub launch no longer changes where events go.
- AC2: Docs name the supervisor agent as the event consumer.
- AC3: Replaced items are closed with a pointer.

# AC Traceability
- request-AC7 -> This backlog slice. Proof: AC1: A terminal hub launch no longer changes where events go.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_013_nest_supervisor_and_butler_split`
- Architecture decision(s): (none yet)
- Request: `req_086_nest_supervisor_butler_is_the_voice_a_headless_supervisor_agent_watches_the_work`
- Primary task(s): `task_043_orchestrate_the_nest_supervisor_and_butler_split`

# Priority
- Priority: Medium
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

