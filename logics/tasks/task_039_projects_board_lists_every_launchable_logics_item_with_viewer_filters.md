## task_039_projects_board_lists_every_launchable_logics_item_with_viewer_filters - Projects board lists every launchable Logics item with viewer filters
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: Implementation delivery
> Reminder: Update status/understanding/confidence/progress and linked request/backlog references when you edit this doc.
> Owner: cdx
> Indicators reviewed: 2026-12-03 17:43:01

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: projects, board, lists, launchable, logics, item, viewer, filters
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Definition of Done (DoD)
- [x] The backlog scope is implemented.
- [x] Acceptance criteria are covered.
- [x] Validation passes.
- [x] Meaningful waves followed ADR 009: affected docs updated and the repo left commit-ready without automatic commits.

# Backlog
- `item_369_projects_board_lists_every_launchable_logics_item_with_viewer_filters`

# Acceptance criteria
- AC1: For cr-0w, the board count matches `logics-manager flow list --kind all` minus done/archived/requests.
- AC2: Filters and search narrow the list; default view equals today's Ready ranking at the top.
- AC3: Owner approved the mockup before the build; tsc clean, vitest and pytest green; laptop and phone shots.

# Plan
- [ ] Use `python3 -m logics_manager flow progress task task_039_projects_board_lists_every_launchable_logics_item_with_viewer_filters.md --progress <n>%` during multi-wave work.
- [ ] Run `python3 -m logics_manager flow finish task task_039_projects_board_lists_every_launchable_logics_item_with_viewer_filters.md` after implementation.

# Validation
- `npm run typecheck` clean; `npx vitest run` 76 files, 604 tests pass (new `projectItems.test.ts`, 12 tests).
- `npm run audit:scroll`: no clipped content.
- pytest: 1416 pass; 3 failures already on HEAD without this change (`test_module_inventory` no brick for runbook ask-the-owner, inbox fixture schema and mission refs).
- AC1: live cr-0w shows 179 open items; `logics-manager flow list --kind all` gives 245 active docs, 66 of them requests: 179.
- AC2: default sort is the Ready ranking; lane grouping keeps ranks 1-8 (Now) then 9+ (Next) at the top on live data.
- AC3: shots in vault `Research/nest-projects/item369/build/` (laptop, phone list, gundam dark), compared with board B in `build/compare.html`.
- Finish workflow executed on 2026-12-07.
- Linked backlog/request close verification passed.

# Report
- New `src/data/projectItems.ts` (filters, sort, grouping, counts, saved filters) and `src/screens/ProjectItems.tsx` (lanes strip, Work items list, side panel that folds, phone search bar and filter bottom sheet).
- Projects detail: the lanes strip and the Work items list replace "What you can start"; hero, why line and gantt sit behind a Roadmap toggle (closed by default, remembered).
- Filters and fold state persist in localStorage; search survives navigation (`useDraft`).
- Rows: rank, ITEM/TASK, status tag, title, ref · request · lane · updated, progress, Start on Ready rows, RUNNING when a live agent holds the item.
- Group option (Lane, Status, None), Lane by default; numbering runs across groups.
- Gundam forces lowercase transforms: uppercase restored for filter labels and group headers.
- Left: the board's project list subline ("N open items, N ready") is not in scope; the list keeps its current sublines.
- Finished on 2026-12-07.
- Linked backlog item(s): `item_369_projects_board_lists_every_launchable_logics_item_with_viewer_filters`
- Related request(s): `req_080_manage_the_work_queue_from_the_nest_projects_board`

# Links
- Request: `req_080_manage_the_work_queue_from_the_nest_projects_board`
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
