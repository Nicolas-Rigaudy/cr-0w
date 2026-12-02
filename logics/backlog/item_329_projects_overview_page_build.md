## item_329_projects_overview_page_build - Projects overview page build
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85%
> Confidence: 80%
> Progress: 100%
> Complexity: High
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-01 15:26:54

# AI Context
- Summary: Build `/projects` from the approved board: every project's state, where it goes and what to start, with filters that open the project page.
- Keywords: nest, projects, overview, build, portfolio, route
- Use when: building or changing the Projects overview screen.
- Skip when: the per-project page (item_222).

# Problem
- Nest has no page that shows all projects; Ready items show nowhere.

# Scope
- In:
  - Route `/projects` and a nav entry; reads the `portfolio` section.
  - Layout B3 from item_328 (groups left, selected project's hero, own milestone roadmap and ranked Start next right), in every Nest theme; top strip, every project row, health pin from a row (sheet with reason). Boards: vault CR-0W/Research/nest-projects/item328/style-*-b3-*.png.
  - Project filter/click opens the project page; hero planet click routing follows item_222.
  - Every row has an action (Start, open project, open MR, resume).
- Out:
  - Project page (item_222).

# Acceptance criteria
- AC1: Matches the board in a board-vs-build compare, phone and laptop, dark and light.
- AC2: Start on a row opens the item_330 sheet with that item.
- AC3: tsc, vitest, audit:scroll pass; live on the tailnet (Nest done = live).

# AC Traceability
- req_075_nest_projects_page_portfolio_roadmap_and_start -> this slice. Proof: Matches the board in a board-vs-build compare, phone and laptop, dark and light.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_075_nest_projects_page_portfolio_roadmap_and_start
- Primary task(s): (none yet)

# Dependencies
- item_328 picks, item_326 data, item_330 start sheet.

# Priority
- Priority: High
- Rationale: owner asked 2026-12-01 to plan Projects and roadmap now, MRs on hold.

# Notes
- Planned 2026-12-01 in a hub session; build each item in a fresh session from this doc.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
