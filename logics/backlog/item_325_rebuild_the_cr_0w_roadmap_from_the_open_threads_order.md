## item_325_rebuild_the_cr_0w_roadmap_from_the_open_threads_order - Rebuild the cr-0w roadmap from the open threads order
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85%
> Confidence: 80%
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Write a new cr-0w roadmap doc that carries the owner's real order (today in Open Threads prose) as milestones and Now / Next / Later lanes, and supersede road_001.
- Keywords: roadmap, cr-0w, order, open threads, now next later, milestones
- Use when: rebuilding or re-ordering the cr-0w roadmap.
- Skip when: roadmap upkeep code (item_324).

# Problem
- road_001 is from 2026-11-05 and no milestone cites a workflow doc (`logics-manager fleet roadmap`). 107 Ready items in cr-0w, order only in Open Threads lines (req_068 to req_075 queues).

# Scope
- In:
  - Read Open Threads (Crow section), every open request and its Execution order, and owner orders recorded on items.
  - Draft road_002: milestones by goal (e.g. Nest daily use, MR flow, Projects and roadmap, butler polish, themes, Dots features, release path), each request placed Now / Next / Later in owner order.
  - Show the draft as a rendered page (vault note + artifact, no ASCII) and get the owner's order before writing it; road_001 set Superseded with a pointer.
  - Open Threads Crow lines that only carried order are shortened to point at the roadmap.
- Out:
  - Other repos' roadmaps (each gets one the first time crow works there, item_324).

# Acceptance criteria
- AC1: road_002 exists, every Ready cr-0w item is reachable from a milestone (crow-roadmap lint clean), owner confirmed the order.
- AC2: `logics-manager fleet roadmap` shows the cr-0w current milestone with done/total.
- AC3: road_001 Superseded; Open Threads order lines point at road_002.

# AC Traceability
- req_075_nest_projects_page_portfolio_roadmap_and_start -> this slice. Proof: road_002 exists, every Ready cr-0w item is reachable from a milestone (crow-roadmap lint clean), owner confirmed the order.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_075_nest_projects_page_portfolio_roadmap_and_start
- Primary task(s): (none yet)

# Dependencies
- Lint from item_324 for the AC; can start before it.

# Priority
- Priority: High
- Rationale: owner asked 2026-12-01 to plan Projects and roadmap now, MRs on hold.

# Notes
- Owner priority order (CLAUDE.md): prod launch > reviews > sprint > management > R&D > side projects.
- 2026-12-01: road_002 written; owner kept the drafted order (Now: Projects, in-flight; Next: butler polish, Desk/Ops, AFK, Dots; Later lane by request). Every open request is cited in a milestone; unlinked Ready items are named. `fleet roadmap` shows milestone 1 at 0/9. road_001 Superseded, Open Threads point at road_002. The crow-roadmap lint check comes with item_324.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
