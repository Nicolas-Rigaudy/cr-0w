## item_483_review_md_from_the_review_ledgers - REVIEW.md from the review ledgers for /code-review
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 75%
> Confidence: 70%
> Progress: 0%
> Complexity: Medium
> Theme: tooling
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: /code-review follows a REVIEW.md in the repo and its folders. crow keeps its review patterns in local ledgers that only the review skill reads.
- Keywords: REVIEW.md, code-review, review ledgers, local/reviews, review skill, category power
- Use when: changing how review patterns reach reviewers.
- Skip when: the review skill's own flow.

# Problem
- The pattern ledgers in local/reviews/ (common.md plus one per project) feed the review skill only.
- Claude Code 2.1.333 and 2.1.334 make `/code-review` follow REVIEW.md at the repo root and in folders, including the cloud ultra review.

# Scope
- In:
  - S1 A script renders REVIEW.md for a personal repo from common.md plus its project ledger.
  - S2 Personal repos get it committed. The review skill keeps the ledgers as the source.
  - S3 Work repos: decide with the owner (untracked file, or an MR per repo).
- Out:
  - Changing ledger content.

# Acceptance criteria
- AC1: `/code-review` in cr-0w flags a ledger pattern on a sample diff.
- AC2: The work-repo choice is recorded.

# AC Traceability
- AC1 -> S1, S2. Proof: review output in Notes.
- AC2 -> S3. Proof: decision in Notes.
- request-AC5 -> this item. Proof: AC1 to AC2.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_089_adopt_tool_updates_nov_dec_2026`
- Primary task(s): (none yet)

# Priority
- Priority: Low
- Category: power
- Size: M
- Rationale: Every reviewer applies known patterns, not only the review skill.

# Notes
- Source: vault CR-0W/Tool updates/2026-12-07 (Claude Code 2.1.333, 2.1.334).
- Draft: S3 needs an owner decision.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
