## item_383_mr_rows_say_why_they_need_you_and_name_the_failed_job - MR rows say why they need you and name the failed job
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: low
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: live MR feed lacks pipeline jobs, so the Pipeline tab is always empty and needs-you rows cannot name the failed job.
- Keywords: nest, desk, mrs tab, needsYou, failed job, pipeline badge, crow-mrs cache
- Use when: changing what an MR row says on the desk or MRs tab.
- Skip when: changing which bucket an MR falls in (item_382 did that).

# Problem
- A desk or MRs-tab row says "needs you" without the reason (failed pipeline vs open thread). The owner could not tell the pipeline was the cause.
- Root cause (checked 08/12): the Pipeline tab (tools/nest/src/screens/MrsGundam.tsx Pipeline()) renders r.jobs, r.failure, r.pipeline_id. Only fixtures (tools/nest/fixtures/states/mrs.json) set them; bin/crow-mrs passes the head_pipeline status only. Every live MR shows "No pipeline details." (seen on !260 running, !263 failed). The ✕/◌ badge works because it only needs the status.
- The fetch exists: bin/crow-forge-read pipeline <iid> returns the latest pipeline and its jobs (stage, status, failure_reason). Nothing in the live feed calls it.
- needsYou (tools/nest/src/data/mrs.ts) classification is fine; item_382 (160fe33) already split red-pipeline MRs into their own desk row.

# Scope
- In: bin/crow-mrs adds jobs, failure (first failed job) and pipeline_id to live rows, at least for the owner's own MRs, refreshed while a pipeline runs (60 s cache); reason label on desk and MRs-tab rows ("pipeline failed: <job>", "N threads open").
- Out: classification rules (item_382), pipeline retry actions.

# Acceptance criteria
- AC1: Live MR rows carry jobs, failure and pipeline_id; the Pipeline tab shows stages and the failure on a real MR.
- AC2: A running pipeline refreshes while it runs, within the crow-mrs cache window.
- AC3: Every needs-you row shows its reason on the desk and MRs tab; a pipeline reason names the failed job.
- AC4: A test fails when a live row (not a fixture) reaches the Pipeline tab without jobs.
- AC5: Live check on the tailnet URL after build, on a running and a failed MR.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.
- request-AC2 -> This backlog slice. Proof: promotable backlog item.
- request-AC3 -> This backlog slice. Proof: delivery chain includes a task-ready backlog item.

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

