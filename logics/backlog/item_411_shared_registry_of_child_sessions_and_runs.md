## item_411_shared_registry_of_child_sessions_and_runs - Shared registry of child sessions and runs
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: shared, registry, child, sessions, runs
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- Each child is known only to the chat that opened it; Butler, a supervisor and Nest cannot see the others'.

# Scope
- In:
  - One registry in local/state: child id, kind (repo session or run), parent chat, task, end state, account, state, last event, updated at.
  - crow handoff and crow dispatch write an entry; run and session state changes update it (reuse cdx agents state from item_335).
  - A crow-core read API and a `crow children` command list live children.
- Out:
  - Acting on children (supervisor slices).

# Acceptance criteria
- AC1: A hand-off and a dispatch each appear in the registry with parent, task and end state.
- AC2: A finished run moves to done in the registry within one crow-core tick.
- AC3: crow children and the crow-core API list the same children.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: AC1: A hand-off and a dispatch each appear in the registry with parent, task and end state.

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

