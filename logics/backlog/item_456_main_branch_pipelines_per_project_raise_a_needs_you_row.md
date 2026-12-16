## item_456_main_branch_pipelines_per_project_raise_a_needs_you_row - Main-branch pipelines per project raise a needs-you row
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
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

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-16T00:21:19.505718+00:00 | cdx | ac2d87f468ff42ca8cf97a27efdcb773 | item-456-main-pipelines | running |  |  |

