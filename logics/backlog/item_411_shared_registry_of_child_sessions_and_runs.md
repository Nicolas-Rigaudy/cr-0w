## item_411_shared_registry_of_child_sessions_and_runs - Shared registry of child sessions and runs
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Owner: crow
> Indicators reviewed: 2026-12-09 15:16:28

# AI Context
- Summary: local/state/children.json lists every repo session and run opened by any chat, with parent, task, end state and live state; `crow children` and GET /api/state/children read it.
- Keywords: shared, registry, child, sessions, runs, crow-children, supervisor
- Use when: a supervisor, Butler or Nest needs to know which children are live and who opened them.
- Skip when: acting on a child (messaging, unblocking): that is item_414 and item_415.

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
- AC1 -> `crow handoff` writes a session entry and passes CROW_CHILD_ID; `crow-runs dispatch` writes a run entry. Proof: tests/test_crow_launch_pick.py (handoff), tests/test_crow_runs_mission.py::test_dispatch_registers_a_child_with_parent_task_and_end_state.
- AC2 -> crow-core ticker `settle` refreshes the children section after every pass; refresh maps ended cdx runs to done/stopped/failed. Proof: tests/test_crow_children.py::test_a_run_moves_from_working_to_done, test_a_stopped_or_failed_run_says_so.
- AC3 -> `crow children --json` and the core `children` section run the same `crow-children json`. Proof: tests/test_crow_children.py::test_list_json_and_core_section_match.
- request-AC1 (req_086) -> this slice.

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
