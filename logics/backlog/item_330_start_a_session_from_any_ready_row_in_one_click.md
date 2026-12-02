## item_330_start_a_session_from_any_ready_row_in_one_click - Start a session from any ready row in one click
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 85%
> Confidence: 80%
> Progress: 80%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: One shared Start action for a Logics item: confirm sheet shows project, item, account (auto by policy) and the exact prompt; it opens a Nest session in that repo told to build the item from its backlog doc.
- Keywords: start, session, ready, item, launch, handoff, account, nest
- Use when: any button that starts work on a Logics item (Projects, project page, Desk).
- Skip when: dispatching background runs or missions.

# Problem
- Today the owner opens a hub session and types 'next work on crow' to get a task picked and launched.

# Scope
- In:
  - Core action `start_item {project, ref, account?}`: builds the prompt from the item (title, doc path, 'build it per its acceptance criteria, read owner-prefs first') and starts the session the way Desk 'New session' does (`act.start`), account by dispatch policy.
  - Shared sheet component reused by Projects, project page and Desk; shows the exact prompt; optional account pick.
  - The item moves to In progress and its request to Now (item_324 hook) when the session starts.
  - A running item shows as running on every list instead of Start (as readyRows already hides live refs).
- Out:
  - Background (unattended) build runs.

# Acceptance criteria
- AC1: From a ready row: one click, the sheet, Start; the session opens in Nest on that repo with the item prompt.
- AC2: The item doc shows In progress and the roadmap lane updates.
- AC3: Unit tests for the prompt builder and the core action.

# AC Traceability
- req_075_nest_projects_page_portfolio_roadmap_and_start -> this slice. Proof: From a ready row: one click, the sheet, Start; the session opens in Nest on that repo with the item prompt.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_075_nest_projects_page_portfolio_roadmap_and_start
- Primary task(s): (none yet)

# Dependencies
- Desk start path (act.start) exists. item_324 for the roadmap move.

# Priority
- Priority: High
- Rationale: owner asked 2026-12-01 to plan Projects and roadmap now, MRs on hold.

# Notes
- 2026-12-02: backend done and live (07a03af): crow-start-item, core GET prompt / POST start, Nest useStartItem sheet, probed live. Owner placed Start on the Projects page: AC1/AC2 close with item_329.
- Planned 2026-12-01 in a hub session; build each item in a fresh session from this doc.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
