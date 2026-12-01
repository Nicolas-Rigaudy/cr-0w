## item_324_roadmap_docs_are_kept_current_by_crow_while_it_works - Roadmap docs are kept current by crow while it works
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 80%
> Progress: 0%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Every step crow takes on a Logics item (create, start, progress, close) also updates the project's roadmap doc, so the roadmap is always the live order.
- Keywords: roadmap, logics, upkeep, place, milestone, progress, skills
- Use when: changing how items are created, started or closed (corpus, implement-task, lifecycle-ops, wrap) or the roadmap doc format.
- Skip when: the page that shows roadmaps (item_328, item_329).

# Problem
- Roadmaps drift: cr-0w road_001 has not changed since 2026-11-05 and cites no workflow doc; the order lives in Open Threads prose.
- Owner 2026-12-01: all roadmaps are Logics docs and crow updates them constantly while it works on tasks.

# Scope
- In:
  - One roadmap doc format for every repo: milestones in order, each with Goal, Target (optional), Exit signal, and a `Now / Next / Later` lane per request it cites; requests list their items in execution order (already the rule).
  - A script `bin/crow-roadmap` over `logics-manager roadmap place` and `fleet roadmap`: `place <ref> [--lane now|next|later] [--after <ref>]`, `move <ref> --before <ref>` (reorder), `sync` (milestone progress from item statuses, closes a milestone when its exit refs are Done).
  - Hooks in the workflow: the corpus skill places a new request (Later by default, asks lane only when unclear); implement-task moves its request to Now on start and runs `sync` on close; lifecycle-ops withdraw/close runs `sync`; `/wrap` runs `sync` for every repo touched.
  - `crow-roadmap lint`: flags Ready items in no milestone and milestones citing nothing; added to `logics-manager health` output read by the brief.
  - Runbook `runbooks/roadmap-upkeep.md` and a line in the skills above.
- Out:
  - Rebuilding the cr-0w roadmap content (item_325).
  - Work projects' team roadmap (item_327).

# Acceptance criteria
- AC1: A new request made with the corpus skill appears in its repo roadmap without a manual step.
- AC2: Starting an item moves its request to Now; closing the last exit ref of a milestone marks it done; `logics-manager fleet roadmap` shows both.
- AC3: `crow-roadmap move` reorders and the Projects page order follows (data only, no page logic).
- AC4: `crow-roadmap lint` lists unplaced Ready items; tests in tests/test_crow_roadmap.py; runbook indexed.

# AC Traceability
- req_075_nest_projects_page_portfolio_roadmap_and_start -> this slice. Proof: A new request made with the corpus skill appears in its repo roadmap without a manual step.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_075_nest_projects_page_portfolio_roadmap_and_start
- Primary task(s): (none yet)

# Dependencies
- None. Parallel with item_325.

# Priority
- Priority: High
- Rationale: owner asked 2026-12-01 to plan Projects and roadmap now, MRs on hold.

# Notes
- Planned 2026-12-01 in a hub session; build each item in a fresh session from this doc.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
