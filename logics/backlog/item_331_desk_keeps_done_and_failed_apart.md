## item_331_desk_keeps_done_and_failed_apart - Desk keeps done and failed apart
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85%
> Confidence: 80%
> Progress: 100%
> Complexity: Low
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The Desk pane 'Done · failed' mixes history with failures; failures move to their own place and Done keeps only what finished well.
- Keywords: desk, done, failed, panes, nest
- Use when: changing Desk pane grouping.
- Skip when: Projects pages.

# Problem
- Owner 2026-12-01: the Desk shows Done · failed, Needs you, Moving and Queued; done and failed should not be together. `tools/nest/src/data/deskPanes.ts:11` PANE_TITLE done = 'Done · failed'.

# Scope
- In:
  - Failed runs go to Needs you (with a Retry/Why action, item_290) or a Failed pane; Done shows only successes. Ask the owner which with rendered options before building.
  - Pane counts and phone short labels follow.
- Out:
  - Desk layout redesign (req_070).

# Acceptance criteria
- AC1: No failed row in Done; failed rows show with their reason and an action.
- AC2: tsc, vitest, audit:scroll pass; live.

# AC Traceability
- req_075_nest_projects_page_portfolio_roadmap_and_start -> this slice. Proof: No failed row in Done; failed rows show with their reason and an action.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_075_nest_projects_page_portfolio_roadmap_and_start
- Primary task(s): (none yet)

# Dependencies
- Build after the parallel MR session lands (Desk.tsx and deskPanes.ts touched by item_312).

# Priority
- Priority: Medium
- Rationale: owner asked 2026-12-01 to plan Projects and roadmap now, MRs on hold.

# Notes
- Planned 2026-12-01 in a hub session; build each item in a fresh session from this doc.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Audit 2026-12-08
- Closed: shipped and in use. Evidence: deskPanes.ts:16 failed->needs pane (never Done); :64-65 and 160fe33 red-pipeline MR own failed row; Desk.tsx:677 shows reason; Desk.tsx:318 Retry; c28f18e DISM tag. Gaps noted: only dismissed failures show in Done; AC2 live check unproven; likely closable Owner confirmed done.
