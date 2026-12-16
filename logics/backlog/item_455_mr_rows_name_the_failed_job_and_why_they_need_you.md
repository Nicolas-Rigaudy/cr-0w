## item_455_mr_rows_name_the_failed_job_and_why_they_need_you - MR rows name the failed job and why they need you
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 80%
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


# R1 landing 2026-12-16
- Live check after the Nest build and core restart (11:12): no open MR on any forge, so AC1 to AC3 cannot be seen live. Check at the next MR with a failed pipeline, then close.
- 2026-12-16 roadmap driver (road_003 R1): stays open: code on main (3b7f5036); the live check needs a real MR with a failed pipeline.
