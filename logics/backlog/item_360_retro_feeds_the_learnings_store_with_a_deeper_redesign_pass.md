## item_360_retro_feeds_the_learnings_store_with_a_deeper_redesign_pass - Retro feeds the learnings store with a deeper redesign pass
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: learning loop
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: retro, feeds, learnings, store, deeper, redesign, pass
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- Retro only applies small local lessons and hides proposals; it never proposes larger changes.

# Scope
- In:
  - retro skill writes every applied or proposed change through `crow learn add` with tier and size
  - small local lessons stay auto-applied, one commit per item so revert is clean
  - deeper pass over the last 7 batch reports and the store: repeated lessons, friction clusters, workflow or skill redesigns, filed as big approve items with evidence
  - size rules written in the skill (what counts as small vs big)
- Out:
  - applying any big change without approval

# Acceptance criteria
- AC3: a batch run on real transcripts produces store items with tiers, one commit per auto item, and at least one cross-batch finding section in the report

# AC Traceability
- request-AC3 -> This backlog slice. Proof: AC3: a batch run on real transcripts produces store items with tiers, one commit per auto item, and at least one cross-batch finding section in the report

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_011_daily_learnings_review`
- Architecture decision(s): (none yet)
- Request: `req_078_daily_learnings_review_approve_what_crow_learns_then_plan_and_launch_it`
- Primary task(s): `task_037_orchestrate_the_daily_learnings_review`

# Priority
- Priority: High
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

