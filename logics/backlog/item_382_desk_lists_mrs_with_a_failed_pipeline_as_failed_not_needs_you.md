## item_382_desk_lists_mrs_with_a_failed_pipeline_as_failed_not_needs_you - Desk lists MRs with a failed pipeline as failed, not needs you
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: low
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-08 16:50:52

# AI Context
- Summary: Nest desk shows the owner's MRs whose head pipeline failed under Needs you; a failed head pipeline must win and show as failed.
- Keywords: desk, lists, mrs, failed, pipeline, not, needs, you
- Use when: fixing MR state classification in the Nest desk or MRs screen.
- Skip when: the change is about pipeline data fetching, not classification.

# Problem
- MRs whose latest (head) pipeline failed show as "Needs you" on the Nest desk instead of failed.
- Seen 08/12/2026 on two of the owner's work MRs before their rebase.
- Likely cause: review/approval state is checked before the pipeline status, so the failure is hidden.
- Repro: any of the owner's MRs with head_pipeline.status == "failed" (glab api projects/<id>/merge_requests/<iid>).

# Scope
- In: MR state order in the desk (tools/nest/src/data/deskPanes.ts and the MR classification it uses); same order on the MRs screen (MrStatus.tsx renders on both).
- Out: pipeline fetching, other pane rules.

# Acceptance criteria
- AC1: An MR with a failed head pipeline shows as failed, never as Needs you, whatever its review state.
- AC2: A test covers a failed-pipeline MR that also waits on the owner.
- AC3: Desk and MRs screen agree; live check on the tailnet URL after build.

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
| 2026-12-08T12:00:00+00:00 | hub | 160fe33 | Red-pipeline MR as its own failed row | succeeded | | Server already ranked failed first; the desk folded it into the need-you line. Live check on the tailnet desk: !263 shows PIPE. |
