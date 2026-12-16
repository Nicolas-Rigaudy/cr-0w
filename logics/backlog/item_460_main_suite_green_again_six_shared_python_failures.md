## item_460_main_suite_green_again_six_shared_python_failures - Main suite green again, six shared Python failures
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 95%
> Progress: 100%
> Complexity: Low
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Six Python tests fail on main and on every branch; fix them so runs can tell their own failures apart.
- Keywords: tests, pytest, red, main, shared failures
- Use when: the suite is red on main.
- Skip when: a branch-only failure.

# Problem
- 2026-12-15 night runs: the same 6 Python tests fail on main and on all 17 batch A branches. Every run report has to name them as "also fails on main". Follows item_388 (Done), which fixed the previous three.

# Scope
- In: find the 6 (`python -m pytest -q tests` on main), fix each at its cause (code or stale fixture), no skips or xfail unless the test is obsolete (say why).
- Out: Go and vitest suites unless they also fail on main.

# Acceptance criteria
- AC1: `python -m pytest -q tests` passes on the branch rebased on main.
- AC2: No test removed or skipped without a reason in Notes.

# AC Traceability
- AC1 -> fixes. Proof: pytest output in Notes.
- AC2 -> Notes.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T23:21:32.514495+00:00 | cdx | 096e910db0bb449a96faf92b34422af8 | item-460-green-main | running |  |  |

# Notes
- Branch `item-460-green-main`, rebased on local main 2026-12-16. Commits: e150b0f8 (doc, In progress), d34f9451 (fixes). Not on main yet: stays In progress until merged.
- Before: `python -m pytest -q tests` on main (inside a queued night run) gave 7 failed, 1584 passed, 3 skipped. Seven, not six: the launch-pick handoff test is parametrized twice.
- Causes and fixes:
  - `test_crow_launch_pick` (3 tests): night runs are drained from the launch queue, so `CROW_LAUNCH_QUEUED` is set; `conftest.run` passed it to the child `crow handoff`, which exited 75 ("still queued") instead of queueing. `conftest.run` now strips it. These pass in a plain terminal; they fail only in queued runs.
  - `test_crow_threads::test_daily_runs_once_and_feeds_the_brief`: `daily(today=...)` checked the given day but `run_reconcile` stamped `datetime.now()`. The test passed only on 2026-12-15. `daily` now records its own day (code fix in `bin/crow_threads.py`).
  - `test_crow_isolation::test_continuing_an_isolated_run_stays_in_its_sandbox`: stale fixture, the args namespace lacked `end_state` (added by the Desk bare-label warning). Added.
  - `test_module_inventory`: `GET /api/stream`, `GET /api/autopilot`, `POST /api/autopilot/{project}` had no brick. Added to `modules/core-api.yaml`.
  - `test_nest_settings::test_engine_names_match_nest_modules_ts`: the Usage page joined `ENGINE_PAGES` in Nest; `NEST_PAGES` in `bin/crow-modules` now lists `usage` too.
- After (AC1): `python -m pytest -q tests` on the branch: 1591 passed, 3 skipped, 0 failed.
- AC2: nothing removed or skipped. The 3 skips predate this item (missing font, ImageMagick, PowerShell, cdx_manager on this machine).
- Remains: land on main, then close.

# R1 landing 2026-12-16
- Closed: merged by 6d6bf25b. 5fb7acac also drops the session child and butler env from test launches. Suite green after every R1 merge.
