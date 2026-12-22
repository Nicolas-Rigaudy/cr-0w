## item_327_work_projects_take_their_roadmap_from_jira_and_the_team_roadmap_doc - Work projects take their roadmap from Jira and the team roadmap doc
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Gate: owner
> Understanding: 85%
> Confidence: 80%
> Progress: 0%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 10:10:48

# AI Context
- Summary: For work projects the portfolio card uses Jira (epics, current sprint, the owner's tickets) as progress and the team roadmap doc (Confluence or vault 10 Work) as direction; Logics items show as small slices and debt.
- Keywords: work, jira, epics, sprint, confluence, vault, roadmap, lambda, portfolio
- Use when: the work side of the portfolio data.
- Skip when: personal repos.

# Problem
- Owner 2026-12-01: Jira is the main follow point for work; the roadmap is mostly in Confluence or the vault; Logics there is technical debt and smaller slices.

# Scope
- In:
  - Find the team roadmap source (Confluence Digital Tech Team pages, vault 10 Work) and record it per work project in local/projects.yaml (`roadmap: {kind, ref}`).
  - Jira: epics with done/total, the active sprint with committed vs done points, the owner's In Progress tickets; reuse item_247's fetch script and cache.
  - Card fields: milestone = current epic or roadmap step, progress from Jira, lanes Now/Next/Later from the roadmap doc when it has them, ready = sprint To Do assigned to the owner, then Logics Ready items labelled `slice` or `debt`.
  - Open question for the owner at build time: mirror the team roadmap into a Logics roadmap doc (one source for the page) or read it live.
- Out:
  - Writing to Jira or Confluence.

# Acceptance criteria
- AC1: The lambda card shows the sprint progress, current epic and the owner's in-progress tickets from Jira.
- AC2: The team roadmap link opens from the card; its steps show as lanes when the doc has them.
- AC3: Logics items on work cards carry a slice/debt label.

# AC Traceability
- req_075_nest_projects_page_portfolio_roadmap_and_start -> this slice. Proof: The lambda card shows the sprint progress, current epic and the owner's in-progress tickets from Jira.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_075_nest_projects_page_portfolio_roadmap_and_start
- Primary task(s): (none yet)

# Dependencies
- item_247 Jira fetch script.
- item_326 card schema.

# Priority
- Priority: Medium
- Rationale: owner asked 2026-12-01 to plan Projects and roadmap now, MRs on hold.

# Notes
- Planned 2026-12-01 in a hub session; build each item in a fresh session from this doc.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
