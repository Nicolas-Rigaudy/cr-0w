## item_344_hub_picks_inline_work_a_supervised_repo_session_or_a_background_run - Hub picks inline work, a supervised repo session or a background run
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95
> Confidence: 90
> Progress: 100%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The hub decides per ask whether to do it inline, open a supervised repo session, or dispatch a background run.
- Keywords: hub, routing, background run, supervised session, triage
- Use when: Changing how the hub routes a request.
- Skip when: Plumbing of cdx send or agent state (item_334, item_335).

# Problem
- The owner decides by hand where each piece of work runs, and asks the hub where to launch a session.
- Easy scoped work with no back-and-forth still takes an interactive session.

# Scope
- In:
  - A routing rule in the hub instructions and a runbook: inline (lookup, small fix, hub-owned work), supervised repo session (repo work with expected back-and-forth or owner decisions), background run (scoped, a ready backlog item or runbook, no owner decision expected, no push, merge, mail or int/prod).
  - The hub states the route in one line and starts it without asking, inside the autonomy rules and the 2-run background cap.
  - A background run that hits a question raises a signal (item_336) and the hub turns it into a supervised session or asks the owner.
- Out:
  - Changing the autonomy table.

# Acceptance criteria
- Three sample asks (a lookup, a design change in a repo, a ready backlog item) get the three different routes, each stated in one line.
- A background run never starts for work that needs a push, merge, mail, Teams or int/prod action.

# AC Traceability
- request-AC8 -> This backlog slice. Proof: Three sample asks (a lookup, a design change in a repo, a ready backlog item) get the three different routes, each stated in one line.
- AC1 (three asks, three routes, one line) -> cb1586d: `bin/crow_route.py` (`decide`, `line`), `bin/crow-route` and `crow route`. Evidence: `tests/test_crow_route.py::test_the_three_samples_get_three_routes_each_in_one_line`, `test_cli_prints_one_line_per_route` (inline / supervised / background from a temp registry with a Ready item), `test_crow_route_subcommand`.
- AC2 (no background run for push, merge, mail, Teams, int/prod) -> cb1586d: `crow_route.outward_asks`; `decide` never returns background when it finds one; `crow-runs dispatch` refuses such a prompt with code `outward_action` (`--force` overrides). Evidence: `test_owner_gated_ready_item_never_goes_background` (7 cases), `test_dispatch_refuses_a_prompt_that_asks_for_a_push`, `test_dispatch_refuses_a_prompt_file_that_asks_for_mail`; rule sentences ("no push", "needs the owner's OK") pass: `test_rules_and_mentions_are_not_asks`, `test_dispatch_lets_rules_through_and_force_overrides`.
- Scope (rule, runbook, signal to session) -> cb1586d: CLAUDE.md routing line, `runbooks/hub-routing.md` (indexed, core brick), `runbooks/hub-events.md` signal row, `runbooks/sub-project-work.md` Decide.
- Validation: `python -m pytest -q tests/test_crow_route.py tests/test_crow_cli.py` 39 passed; full `python -m pytest -q tests` 1128 passed, 1 failed (`test_module_inventory`: 12 scripts of other work have no brick, e.g. crow-confluence, crow-hub-active; the 3 pieces added here are in modules/core.yaml).

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_010_crow_multi_agent_channel`
- Architecture decision(s): (none yet)
- Request: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`
- Primary task(s): `task_036_orchestrate_the_crow_multi_agent_channel`

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-09T12:30:15.650050+00:00 | cdx | 26ebb7f739ac4eff9e3fb41d810c4110 | hub routing rule (item_344) | succeeded |  | cb1586d on main. bin/crow-route is not executable (the run cannot chmod); `crow route` calls it through python3. |

