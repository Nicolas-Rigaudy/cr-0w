## item_379_core_caches_forge_reads_by_mr_head - Core caches forge reads by MR head
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 85%
> Confidence: 75%
> Progress: 10%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-07 15:29:55

# AI Context
- Summary: crow-core caches crow-mrs show (diff, threads) per MR and only re-reads the forge when the MR head or its updated time changes.
- Keywords: crow-mrs, cache, forge, gitlab, review, mr head
- Use when: MR screens wait on GitLab.
- Skip when: review decisions (already local since 48d21db).

# Problem
- `GET /api/reviews` runs `crow-mrs show`, which reads diff and threads from GitLab on every call: 2.9 s measured 2026-12-07.
- The findings file it merges in reads in 0.1 s. Every reload after a send or a poll pays the forge cost again.

# Scope
- In:
  - Cache the forge part keyed by repo, number, head sha and updated_at (from the MR list core already has).
  - Serve findings fresh from `crow-review-run show` and merge with the cached forge part.
  - Invalidate after an act that posts (comment, reply, resolve, push) for that MR.
- Out:
  - MR list refresh cadence

# Acceptance criteria
- AC1: A second open of the same review answers under 200 ms when the MR did not change.
- AC2: A new push or a posted comment shows on the next open.
- AC3: Go tests for hit, miss on head change, invalidate on act.

# AC Traceability
- request-AC3 -> AC1-AC3.
- request-AC5 -> Notes. Proof: open time before and after.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_083_nest_answers_every_action_at_once`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Small change, removes the slowest wait left on the MR screens.

# Notes
- Planned 2026-12-07 from the owner's feedback on Nest speed.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Tasks
- `task_040_core_caches_forge_reads_by_mr_head`
