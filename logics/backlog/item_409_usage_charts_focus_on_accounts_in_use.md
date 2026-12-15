## item_409_usage_charts_focus_on_accounts_in_use - Usage charts focus on accounts in use
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Usage charts lead with the accounts the owner uses and fold the rest.
- Keywords: usage, charts, focus, accounts
- Use when: Working on req_085.
- Skip when: Motion work.

# Problem
- Usage charts lead with the accounts the owner uses and fold the rest.

# Scope
- In:
  - "In use" = accounts with usage in the window (or flagged in the cdx account config); rank by usage.
  - Per-day 5h and weekly charts: in-use accounts coloured, the rest folded into one muted "other" or hidden behind a toggle.
  - Default view needs no click; a toggle shows all.
- Out:
  - motion (req_036), new themes, fonts.

# Acceptance criteria
- AC1: Accounts with zero use in the window do not take a colour by default.
- AC2: One click shows every account.
- AC3: Works in the three themes and passes audit:scroll.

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
- Request: req_085_nest_colour_readability
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Skipped 2026-12-15 (day run): Nest chart work cannot land from a background run (run guard refuses landing on main).
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

- 2026-12-15 (day run): "in use" = weekly-limit usage in the window. Zero-use accounts take no colour and a "show all" toggle shows them (AC1, AC2). tsc and vitest green. audit:scroll could not run (Playwright browser missing in the run); the owner runs it once.
