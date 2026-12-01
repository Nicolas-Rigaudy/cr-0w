## req_075_nest_projects_page_portfolio_roadmap_and_start - Nest Projects page shows where every project is, where it goes and what to start
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Complexity: High
> Theme: Nest
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.

# AI Context
- Summary: A Nest Projects page: unfiltered it shows the state of every project (health, milestone, progress, in flight, next up); filtered on one project it shows its roadmap and what can be started, each row launching a session in one click. Roadmaps are Logics docs that crow keeps current while it works.
- Keywords: nest, projects, portfolio, roadmap, health, now next later, ready, start session, jira, logics
- Use when: building the Projects page, the portfolio data, roadmap upkeep or one-click starts.
- Skip when: the MR review redesign (req_071), the Desk layout beyond done/failed.

# Needs
- Owner 2026-12-01: "annoying to have to launch a session every time with 'next work on crow' when i could see the roadmap, choose a task and launch it straight away."
- Owner 2026-12-01: "in projects each should show their roadmap and if i go in projects without filtering it should show the global state of all my projects. build it from deck but also from best practice and good project management suites: a page that lets me see where everything is right now, where it's going and what i can work on."
- Nest has no Projects page. The Desk Ready list (item_246) is gone since the Desk rebuild (`readyRows` in `tools/nest/src/data/ready.ts` has no caller), so nothing Ready shows anywhere.

# Context
- Deck baseline (`tools/crow-deck/projects.go`, `projects_data.go`, task_007): strip with the nearest target, projects in three groups by health (late, at risk, on time, no date, idle), two rows per project (facts, next action), detail pane, roadmap bar per project with the owner's commits per day under it. Data built in Go from crow-registry, roadmap docs (`- Target:` lines), threads and MRs.
- `logics-manager fleet roadmap --format json` reads every repo's roadmap docs; `logics-manager roadmap place` puts refs into milestones. `bin/crow-ready json` lists Ready items (cap 30, per project cap).
- Roadmap docs today: cr-0w road_001 is stale since 2026-11-05 and cites no workflow doc; archeotech-dotfiles, lazytf, obsidian-stacks, poseidon have one; lambda and homelab have none. The owner's order lives in prose in Open Threads.
- Best practice (vault note `CR-0W/Research/nest-projects/projects-roadmap-plan.md`): Linear initiatives > projects > issues with health on track / at risk / off track / stale and a latest update line; Asana portfolios (health, progress, due per project in one table); Jira Plans (timeline across projects, progress against baseline); Now / Next / Later lanes for intent without fake dates.
- Owner decisions 2026-12-01:
  - Health is computed, the owner can pin another value with a one-line reason; the pin expires after 7 days.
  - All roadmaps are Logics roadmap docs. Crow updates them as it works (placing new items, moving progress, closing milestones), not in a separate grooming pass.
  - Work projects (lambda, web, mobile): Jira is the main follow point; the roadmap lives in Confluence or the vault (10 Work). Logics there holds technical debt and smaller slices for the owner.
  - The MR review redesign (req_071) waits: another session fixes MR bugs, so no work on MRs/Desk MR code from this request until it lands.

# Acceptance criteria
- AC1: `/projects` with no filter shows every active project with health, current milestone and progress, target date, what is in flight, and the next ready item; counts in a top strip.
- AC2: `/projects?project=<name>` (or `/p/<name>`) shows that project's roadmap (milestones, Now / Next / Later), ranked ready items, in flight work, MRs and recent activity.
- AC3: Any ready row starts a session on that item in one click plus the confirm sheet, account picked by policy, with the backlog doc as the task.
- AC4: Starting, finishing or adding an item updates the project's roadmap doc without a manual step; `logics-manager fleet roadmap` shows the change.
- AC5: Work projects show Jira (epics, sprint, the owner's tickets) as the main progress, the team roadmap doc as the direction, and Logics items as small slices and debt.
- AC6: Mockups approved before any page build (layout, then styling), phone and laptop, dark and light.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Scope
- In: roadmap upkeep, cr-0w roadmap rebuild, portfolio data, work project sources, mockups, overview build, project page build (item_222), one-click start, Desk done/failed split.
- Out: MR review redesign (req_071), timeline editing by drag of dates (reorder only), Jira writes.

# Execution order
1. item_325 rebuild the cr-0w roadmap from the open threads order (owner confirms the order) and item_324 roadmap upkeep rule, in parallel.
2. item_326 portfolio data (script + core section); deck Projects tab reads it too. item_327 work sources after item_247's Jira fetch.
3. item_328 mockups from real portfolio data, owner picks layout, then styling.
4. item_330 one-click start (shared sheet), then item_329 overview build, then item_222 project page (scope updated).
5. item_331 Desk done/failed split once the MR session has landed (Desk files overlap).
- Related: item_307 in-flight data (In flight section), item_247 Jira sprint fetch, req_073 (unfinished work per project).

# Risks
- Roadmap docs drift again if upkeep depends on memory: item_324 puts it in the scripts and skills that start and close items.
- Desk and router files are touched by the parallel MR session: build after it lands, rebase before.

# Companion docs
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- `tools/crow-deck/projects.go`, `tools/crow-deck/projects_data.go`
- `tools/nest/src/data/ready.ts`, `tools/nest/src/screens/Desk.tsx`
- `bin/crow-ready`, `bin/crow-registry`, `logics-manager fleet roadmap`
- Linear docs: https://linear.app/docs/initiative-and-project-updates

# Backlog
- item_324_roadmap_docs_are_kept_current_by_crow_while_it_works
- item_325_rebuild_the_cr_0w_roadmap_from_the_open_threads_order
- item_326_portfolio_data_for_every_project_in_one_script_and_core_section
- item_327_work_projects_take_their_roadmap_from_jira_and_the_team_roadmap_doc
- item_328_projects_page_mockups_overview_and_project_page
- item_329_projects_overview_page_build
- item_330_start_a_session_from_any_ready_row_in_one_click
- item_331_desk_keeps_done_and_failed_apart
- item_222_nest_project_page_and_planet_click_routing (existing, scope updated)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
