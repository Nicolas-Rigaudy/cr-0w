## item_460_main_suite_green_again_six_shared_python_failures - Main suite green again, six shared Python failures
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 80%
> Confidence: 80%
> Progress: 0%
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

