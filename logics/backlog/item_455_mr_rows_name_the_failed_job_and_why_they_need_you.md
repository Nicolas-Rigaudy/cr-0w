## item_455_mr_rows_name_the_failed_job_and_why_they_need_you - MR rows name the failed job and why they need you
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: MR rows name the failed job and why they need you.
- Keywords: mrs, pipeline, jobs, needs you, desk, reason label
- Use when: Building this slice.
- Skip when: Other work.

# Problem
- A Desk or MRs-tab row says "needs you" without the reason; live MRs show "No pipeline details." (split from item_383, see its root cause).

# Scope
- In:
  - bin/crow-mrs adds jobs, failure (first failed job) and pipeline_id to live rows via bin/crow-forge-read pipeline, at least for the owner's own MRs, 60 s cache while a pipeline runs.
  - Reason label on Desk and MRs-tab rows: "pipeline failed: <job>", "N threads open".
- Out:
  - Main-branch pipelines (item_456).
  - Classification rules (item_382), retry actions.

# Acceptance criteria
- AC1: A live MR with a failed pipeline shows its jobs in the Pipeline tab and "pipeline failed: <job>" on its rows.
- AC2: An MR waiting on threads shows "N threads open".
- AC3: Live tailnet page checked after npm run build, zoom-checked shot in gundam dark.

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
- Dependencies: None.
- Owner OK 2026-12-15: item_383 split in two, this is slice (a).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

