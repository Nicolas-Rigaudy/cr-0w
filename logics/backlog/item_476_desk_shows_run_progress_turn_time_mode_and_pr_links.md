## item_476_desk_shows_run_progress_turn_time_mode_and_pr_links - Desk shows run progress, last turn time, permission mode and PR links
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: tooling
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The Desk is silent between turns and shows no turn time, permission mode or PR link. cdx conversation JSON now carries all four.
- Keywords: progress, kind progress, turn duration, permission_mode, PR links, Desk, Nest chat, conversation json, category power
- Use when: adding live run detail to Desk rows, session detail or Nest chat.
- Skip when: background tasks (item_475).

# Problem
- Between turns a run shows nothing in Nest chat or Desk detail. The owner cannot tell what it is doing.
- cdx 0.30.0 adds turn durations, todo, permission mode and PR links to the conversation JSON. 0.31.3 adds Claude progress summaries and 0.31.5 tags them `kind: "progress"`.
- crow-core and Nest read none of these fields.

# Scope
- In:
  - S1 crow-core passes progress entries (`kind: "progress"`) to Nest. Chat and Desk detail show the latest one under a running turn.
  - S2 Desk rows show the last turn duration and a badge for the permission mode (plan, default, bypass).
  - S3 PR or MR links from the conversation show as a link on the row and in detail.
- Out:
  - Changing cdx output.
  - A new Desk screen. This fills existing rows and detail.

# Acceptance criteria
- AC1: A running session shows its latest progress line in Nest chat and Desk detail, updated without a page reload.
- AC2: Desk rows show the last turn time and the permission badge.
- AC3: A session that opened a PR shows the link on its row.

# AC Traceability
- AC1 -> S1. Proof: core test on a fixture conversation and a live check.
- AC2 -> S2. Proof: Nest fixture and a dark-theme shot.
- AC3 -> S3. Proof: fixture with PR links.
- request-AC2 -> this item. Proof: AC1 to AC3.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_089_adopt_tool_updates_nov_dec_2026`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Category: power
- Size: M
- Rationale: Owner priority: Nest and the system behind it first.

# Notes
- Source: vault CR-0W/Tool updates/2026-12-07 (cdx 0.29.4, 0.29.5) and 2026-12-18 cdx (0.30.0, 0.31.3, 0.31.5), adoption rows 2 and 4.
- Related: item_447 (mission detail like a session) can reuse the same fields.
- Tokens: the supervisor and Butler can read one progress line instead of a transcript tail.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
