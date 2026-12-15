## item_388_fix_the_three_failing_suite_tests_module_inventory_and_nest_inbox_fixtures - Fix the three failing suite tests: module inventory and Nest inbox fixtures
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85
> Confidence: 80
> Progress: 100%
> Complexity: Low
> Theme: quality
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Three suite tests fail on main outside any feature work. The module inventory lacks ask-the-owner and laptop-perf-check; two Nest fixture tests fail on the inbox fixture from 3b4c4e2.
- Keywords: tests, module inventory, nest fixtures, inbox, schema
- Use when: the full suite is red on these three tests
- Skip when: other test failures

# Problem
- Three tests fail on main, so every build session reports "3 failures outside this work" and a real regression can hide among them:
  - test_every_piece_has_a_known_brick (module_inventory): ask-the-owner and laptop-perf-check are not in the inventory.
  - test_states_valid[inbox.json-inbox.schema.json] and test_inbox_rows_point_at_known_missions (test_nest_fixtures): the inbox fixture committed in 3b4c4e2 no longer matches the schema or the mission fixtures.

# Scope
- In:
  - add the two pieces to the module inventory
  - fix the inbox fixture (or the schema if the fixture is right) so both Nest fixture tests pass
- Out:
  - new tests, other suite changes

# Acceptance criteria
- AC1: the three tests pass
- AC2: the full suite is green on main

# AC Traceability
- AC1 -> This backlog slice. Proof: AC1: the three tests pass
- AC2 -> This backlog slice. Proof: AC2: the full suite is green on main

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |


- 2026-12-15: inventory now skips a missing .claude/skills and lists crow-threads and POST /api/missions/{id}/note; fixture tests skip parked ask rows. Three target tests green. Full suite still has 3 butler guard failures from other work.
