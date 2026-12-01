## item_328_projects_page_mockups_overview_and_project_page - Projects page mockups, overview and project page
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 100%
> Confidence: 95%
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Mockups of the Projects overview (all projects) and the project page (one project), drawn from real portfolio data, phone and laptop, dark and light; owner picks a layout, then a styling.
- Keywords: mockups, projects, overview, project page, roadmap, timeline, design
- Use when: designing the Projects pages.
- Skip when: building them (item_329, item_222).

# Problem
- No board exists for a Projects page. item_222 planned only the per-project page from the hero click; the owner now wants the overview as the main view.

# Scope
- In:
  - Overview options (2-3): A table like Asana portfolios (one row per project: health, milestone bar, target, now, next up with Start); B lanes like the deck (grouped by health, two-line cards, detail on click); C timeline like Jira Plans (milestone bars across projects on a date axis, commits under, Now/Next/Later for undated). Each keeps a top strip and a 'Start next' list across projects.
  - Project page options (2): roadmap first (milestones, then Now/Next/Later lanes of requests with their ready items and Start) vs work first (ready and in flight on top, roadmap below). Both include MRs, needs you, activity, and the work-project variant (Jira sprint, team roadmap link, slices/debt).
  - Real data from `crow-portfolio json` (or a fixture made from it), per design prefs: compare pages via bin/crow-compare in the vault `CR-0W/Research/nest-projects/`, design-notes.md kept, no chat panel reserved, axes labelled on timelines.
  - After the layout pick: 3-4 stylings in the current Nest themes (gundam, modern, cyber), owner picks.
- Out:
  - Build.

# Acceptance criteria
- AC1: Owner picked an overview layout and a project page layout; picks recorded here and in design-notes.md.
- AC2: Owner picked a styling; boards for phone and laptop, dark and light, saved in the vault folder.

# AC Traceability
- req_075_nest_projects_page_portfolio_roadmap_and_start -> this slice. Proof: Owner picked an overview layout and a project page layout; picks recorded here and in design-notes.md.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_075_nest_projects_page_portfolio_roadmap_and_start
- Primary task(s): (none yet)

# Dependencies
- item_326 data (a fixture from it is enough).

# Priority
- Priority: High
- Rationale: owner asked 2026-12-01 to plan Projects and roadmap now, MRs on hold.

# Outcome (01/12)
- AC1 overview: B3. Health groups with sparklines left; the selected project's hero sentence, own milestone roadmap and ranked Start next on the right. B2a, B2b, A, C rejected.
- AC1 project page: S1 Stacked. Header, hero sentence, readouts, full-width milestone gantt, then What you can start beside In flight. Phone: Start first, then the gantt. P1, P2, S2 rejected.
- AC2 styling: owner's call is no single styling. Both pages follow the Nest theme system; renders in gundam, modern and cyber, dark and light, audit clean.
- Boards and notes: vault `CR-0W/Research/nest-projects/item328/` (design-notes.md, compare-item328-*.html, style-*.png, project-s-*-phone-*.png). Generators: local/state/shots/nest-ds/gen_projects.py, gen_projects2.py.

# Notes
- Design rules: local/prefs/design.md, runbooks/design-sessions.md; Nest design system vault Research/nest-gundam/design-system/design-system.md.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
