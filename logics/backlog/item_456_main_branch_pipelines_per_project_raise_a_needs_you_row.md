## item_456_main_branch_pipelines_per_project_raise_a_needs_you_row - Main-branch pipelines per project raise a needs-you row
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 60%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Main-branch pipelines per project raise a needs-you row.
- Keywords: pipeline, main, merge pipeline, github, gitlab, needs you
- Use when: Building this slice.
- Skip when: Other work.

# Problem
- Pipelines on the default branch after a merge or push have no MR, so no feed shows them; a red cr-0w main (GitHub workflow, forge: none) shows nowhere (split from item_383).

# Scope
- In:
  - Latest default-branch pipeline per registered project with CI (GitLab and GitHub, incl. forge: none repos with a remote and a workflow), with jobs and the failed job, in the pipeline view.
  - A failed one raises a needs-you row "main pipeline failed: <job>".
- Out:
  - Per-MR rows (item_455).
  - Retry actions.

# Acceptance criteria
- AC1: A red main pipeline in any registered project shows as a needs-you row naming the job.
- AC2: cr-0w GitHub workflow runs are read although projects.yaml says forge: none.
- AC3: Live tailnet page checked after npm run build.

# AC Traceability
- Owner picks 2026-12-15 -> This backlog slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (none; split from item_383)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Owner decision session 2026-12-15.

# Notes
- Dependencies: After item_455 (shares the pipeline view). Blocked until item_455 is on main (keeps autopilot off it).
- Owner OK 2026-12-15: item_383 split in two, this is slice (b).

- 2026-12-16 branch `item-456-main-pipelines`, commit b2998f28, not on main:
  - bin/crow-mrs json adds `mains`: the latest default-branch pipeline per project with CI {project, name, scope, forge, repo, branch, state, url, at, sha, jobs, failure?}. GitLab: default branch, latest pipeline on it, its jobs. GitHub: latest push/schedule/dispatch run of each workflow on the default branch, merged (stage = workflow name). Rides the 60 s mrs cache. A failing call leaves that project out. Schema mrs.schema.json updated.
  - AC2: a `forge: none` repo counts when its origin is on github.com or gitlab.com and it has .github/workflows/*.yml or .gitlab-ci.yml. Checked live: cr-0w resolves to GitHub and reads main red (`gate` fails on ubuntu and macos, run of 2026-12-15 23:46 UTC).
  - AC1: crow-core adds a failed row per red main pipeline: kind mr, source section `pipelines`, title "main pipeline", why "main pipeline failed: <job>" (first failed job not allowed to fail). Green or running mains add no row. The Desk shows it as a PIPE row; its action reads "Open pipeline" and opens the forge page. work-item.schema.json and Nest's WorkItem type accept section `pipelines`.
  - Tests: test_crow_mrs (4 new), go TestRedMainPipelineIsARow, Desk openLabel test. pytest 1588 pass, 7 fail that fail on main too (test_crow_isolation continuing run, test_crow_launch_pick x3, test_crow_threads daily, test_module_inventory core-route /api/stream, test_nest_settings engine names). go test ./... and vitest (762) pass, tsc clean.
  - Remains: (1) the pipeline view on the MRs screen does not list main pipelines yet. Where they go (own section per project, or a row in the MR list) is a layout pick: render boards and ask the owner before building. (2) AC3 live check after landing: npm run build, core restart, see the cr-0w red main row on the tailnet Desk.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-16T00:21:19.505718+00:00 | cdx | ac2d87f468ff42ca8cf97a27efdcb773 | item-456-main-pipelines | running |  |  |

# R1 landing 2026-12-16
- Merged to main by 52f9f638. Left: main pipelines on the MRs screen (layout pick first), AC3 live check.
- 2026-12-16 roadmap driver (road_003 R1): stays open: waits for the MRs screen layout pick.
