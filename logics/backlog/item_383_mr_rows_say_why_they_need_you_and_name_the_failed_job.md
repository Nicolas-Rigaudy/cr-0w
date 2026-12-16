## item_383_mr_rows_say_why_they_need_you_and_name_the_failed_job - MR rows say why they need you and name the failed job
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: low
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-16 00:29:33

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
- Merge pipelines are invisible (added 10/12): pipelines that run on main after a merge or push have no MR, so no feed shows them. cr-0w is the case in point: .github/workflows/ci.yml runs on push to main (GitHub origin), local/projects.yaml says `forge: none`, and a red main pipeline shows nowhere in Nest.

# Scope
- In: bin/crow-mrs adds jobs, failure (first failed job) and pipeline_id to live rows, at least for the owner's own MRs, refreshed while a pipeline runs (60 s cache); reason label on desk and MRs-tab rows ("pipeline failed: <job>", "N threads open").
- In: merge pipelines, i.e. the latest default-branch pipeline per registered project with CI (GitLab and GitHub, incl. repos marked `forge: none` that have a remote and a workflow), with jobs and the failed job, shown in the pipeline view; a failed one raises a needs-you row ("main pipeline failed: <job>").
- Out: classification rules (item_382), pipeline retry actions.

# Acceptance criteria
- AC1: Live MR rows carry jobs, failure and pipeline_id; the Pipeline tab shows stages and the failure on a real MR.
- AC2: A running pipeline refreshes while it runs, within the crow-mrs cache window.
- AC3: Every needs-you row shows its reason on the desk and MRs tab; a pipeline reason names the failed job.
- AC4: A test fails when a live row (not a fixture) reaches the Pipeline tab without jobs.
- AC5: Live check on the tailnet URL after build, on a running and a failed MR.
- AC6: Merge pipelines show in the pipeline view per project; a failed main pipeline in cr-0w (GitHub Actions) appears with its failed job and raises a needs-you row on the desk.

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

- 2026-12-15 branch `item-383-mr-reasons`, commit 3b7f5036 (slice (a), item_455), not on main:
  - bin/crow-mrs adds jobs [{name, stage, state, duration?, allowed?, reason?}], failure ("job (stage): reason", first failed job not allowed to fail) and pipeline_id (GitLab) to live rows. GitLab: one jobs call per MR with a head pipeline; GitHub: the PR checks. A failing jobs call keeps the row. Schema mrs.schema.json updated.
  - AC2: no extra cache. The whole crow-mrs list is rebuilt every 60 s (CACHE_TTL), so a running pipeline's jobs update each minute.
  - Desk reason: crow-core work rows say "pipeline failed: <job>" and "N threads open" (were "red pipeline", "N open threads"). MRs tab: needs-you rows show the same reason in the sub line; the band says "CI failed on <job>".
  - AC4: tools/nest/fixtures/live/mr-row.json is the row crow-mrs builds from a mocked live forge reply (tests/test_crow_mrs.py keeps it equal); MrsPipeline.live.test.tsx fails when it reaches the Pipeline tab without jobs.
  - Tests: pytest test_crow_mrs + contract suites, go test ./internal/work, vitest (730) and typecheck all pass.
  - Remains: AC5 live check (owner: npm run build, core restart, look at a running and a failed MR). AC6 merge pipelines (item_456) not started: blocked until slice (a) is on main, and one scope per run.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |


- 2026-12-15 lane c: skipped. Spans crow-mrs live forge fetches (work repos), GitHub merge pipelines for cr-0w, desk rows and a tailnet live check. Too wide for one lane run; split into (a) per-MR jobs and reason label, (b) merge pipelines.
- Owner OK 2026-12-15 (decision session): split in two. Slice (a) per-MR failed job and reason label: item_455. Slice (b) main-branch pipelines: item_456. This item closes when both land.

# R1 landing 2026-12-16
- Closed as merged into item_455 (owner OK 2026-12-16). Same commit 3b7f5036.
