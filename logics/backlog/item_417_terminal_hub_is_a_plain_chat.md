## item_417_terminal_hub_is_a_plain_chat - Terminal hub is a plain chat
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 90%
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
- AC1: `crow hub` no longer calls `crow-accounts vision`; `crow-accounts vision` with no name sets only the cdx fallback. Commit 49805ad; tests `test_the_hub_passes_the_hub_scope`, `test_the_hub_keeps_the_default_without_scopes`, `test_vision_without_holder_sets_only_the_fallback`.
- AC2: CLAUDE.md, runbooks/hub-events.md, hub-routing.md, sub-project-work.md and dispatch-background-runs.md name Butler and the supervisor agent as event consumers. Commit 49805ad.
- AC3: item_345 withdrawn (superseded by item_414), item_346 withdrawn (superseded by this item), item_339 notes the withdrawn hub-restart part.
- Branch: `item-417-plain-hub` (unmerged). Status stays In progress until the hub lands it on main.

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
| 2026-12-10T14:34:24.122896+00:00 | cdx | 40a89d3264124857822058d5ec9a2bb3 | item_417 terminal hub plain chat | succeeded |  |  |

