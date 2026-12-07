## item_369_projects_board_lists_every_launchable_logics_item_with_viewer_filters - Projects board lists every launchable Logics item with viewer filters
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85%
> Confidence: 80%
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-03 17:43:01

# AI Context
- Summary: The Projects board "What you can start" becomes a full item list per project: backlog items and tasks in any open status, with type, status and focus filters taken from the Logics viewer, scrolling instead of a cap of 8.
- Keywords: nest, projects board, ready items, logics items, filters, portfolio, crow-portfolio
- Use when: changing which Logics items the board lists or how they filter.
- Skip when: item actions (item_371), item detail (item_370).

# Problem
- `bin/crow-portfolio:210-219` keeps only backlog items with status Ready; `Projects.tsx:114` cuts to 8 (`START_MAX`). Drafts, Proposed, In progress and tasks never show.

# Scope
- In:
  - `bin/crow-portfolio` emits `items[]` per project: ref, kind (backlog/task), title, status, progress, request ref, roadmap lane, updated; Ready ranking unchanged for the default sort. Keep `ready[]` until Nest moves over.
  - Nest list: filters type (backlog/task), status (Draft, Ready, In progress, Blocked), focus (all, ready to start, blocked, recent) mirroring the viewer's focus set; search by title; sort by rank, updated, progress. Scrolls (no keybinds).
  - Items held by a live agent stay marked "running" rather than hidden.
  - Uses the Nest design system components; mockup shown before the build.
  - Mockup approved 2026-12-07 (asks 20261207-092140-698b75, -57dfd4): filters in a side panel (B), collapsible; list grouped by roadmap lane (Now, Next, Later, No lane) by default. Boards and render script: vault `Research/nest-projects/item369`, `tools/nest/scripts/projects-items-mockups.mjs`.
- Out: actions (item_371), detail (item_370), done and archived items.

# Acceptance criteria
- AC1: For cr-0w, the board count matches `logics-manager flow list --kind all` minus done/archived/requests.
- AC2: Filters and search narrow the list; default view equals today's Ready ranking at the top.
- AC3: Owner approved the mockup before the build; tsc clean, vitest and pytest green; laptop and phone shots.

# AC Traceability
- req_080-AC1 -> This backlog slice.

# Dependencies
- None. Feeds item_370 and item_371.

# Links
- Request: req_080_manage_the_work_queue_from_the_nest_projects_board

# Priority
- Priority: High
- Rationale: The owner cannot see what there is to launch.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-03T16:42:19.113067+00:00 | cdx | a6ed6e86b0364b4d989af982b15aae57 | item_369 board lists every item | succeeded |  |  |


# Tasks
- `task_039_projects_board_lists_every_launchable_logics_item_with_viewer_filters`

# Notes
- Task `task_039_projects_board_lists_every_launchable_logics_item_with_viewer_filters` was finished via `logics-manager flow finish task` on 2026-12-07.
