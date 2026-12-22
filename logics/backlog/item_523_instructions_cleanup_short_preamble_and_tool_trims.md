## item_523_instructions_cleanup_short_preamble_and_tool_trims - Instructions cleanup, short run preamble and tool trims
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 80%
> Progress: 0%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The cheap cuts of queue flow step 2 that req_090 does not carry.
- Keywords: instructions, preamble, doctor, tidy, tools, rtk, subagents
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- Every run starts at about 33k tokens (median of 92 runs). Rules repeat across files and carry incident stories.

# Scope
- In:
  - One home per rule; dated stories move to `local/prefs/history.md`, read by the retro only.
  - A short run preamble built from the cleaned files, MCP per kind.
  - `crow doctor instructions` checks size budgets; a tidy run once a month proposes a diff.
  - Tool trims: playwright only in the design and verify kinds, unused plugin skills off the hub profile, rtk exclusions for `tsc`, `go test` and JSON output, Sonnet as default for `general-purpose` and `Explore` subagents.
- Out:
  - What `item_505_trim_what_a_session_reloads_after_each_summary` already covers: check it first and take only the rest.
  - Dropping a rule. Rules move or merge, none disappears.

# Acceptance criteria
- AC1: Every rule has one home and none is lost.
- AC2: The median start of a run is measured before and after.
- AC3: `crow doctor instructions` fails on a file over its budget.

# AC Traceability
- AC1 -> this item. Proof: before and after rule list.
- AC2 -> this item. Proof: token figures.
- AC3 -> this item. Proof: test.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_093_queue_flow_one_code_queue_and_a_daily_groomer`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Queue flow step 2 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.

# Dependencies
- `item_505_trim_what_a_session_reloads_after_each_summary`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
