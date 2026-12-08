## task_018_nest_app_shell_on_core_fixtures - Nest app shell on core fixtures
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: Implementation delivery
> Reminder: Update status/understanding/confidence/progress and linked request/backlog references when you edit this doc.
> Owner: crow
> Indicators reviewed: 2026-11-10 17:39:42

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: nest, app, shell, core, fixtures
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Definition of Done (DoD)
- [x] The backlog scope is implemented.
- [x] Acceptance criteria are covered.
- [x] Validation passes.
- [x] Meaningful waves followed ADR 009: affected docs updated and the repo left commit-ready without automatic commits.

# Backlog
- `item_137_nest_app_shell_on_core_fixtures`

# Acceptance criteria
- AC1: `tools/nest` builds and serves locally, and installs as a PWA from Chrome on the phone over the tailnet. Proven 2026-11-10 (task_020 step 1).
- AC2: Home, Missions, Mission detail and inbox render every item_119 fixture case (working, needs you, failed, sleeping, queued) with no hardcoded sample data in the components.
- AC3: Swapping the fixture adapter for an API adapter touches only the data layer (one interface, typed from the fixtures).
- AC4: The look matches the approved item_138 boards (laptop, Fold cover and inner, both themes); the owner approves it side by side with the boards on the canvas.
- AC5: Bundle size recorded with a budget in the notes.

# Plan
- [ ] Use `python3 -m logics_manager flow progress task task_018_nest_app_shell_on_core_fixtures.md --progress <n>%` during multi-wave work.
- [ ] Run `python3 -m logics_manager flow finish task task_018_nest_app_shell_on_core_fixtures.md` after implementation.

# Validation
- (no validation recorded yet)
- Finish workflow executed on 2026-12-08.
- Linked backlog/request close verification passed.

# Report
- 2026-11-10: laptop Home hero (item_155, layout A, pass 7 head, work-driven face) and laptop Home rails + account gauges approved and committed (2bd9e5e, c507221, dc02d78). Next: laptop Missions vs missions-board(+cyber): kp title row, 5 columns (Ready+Scheduled, Queued, Running n/2, Needs you+failed, Done today), bottom lane timeline + 7-day runs chart. Board renders in local/state/shots/nest-rebuild/boards/.
- 2026-11-10: Home design pass split out to req_053 / task_019 (items 161-166). Palette B Netrunner chosen. Run it before laptop Missions so Missions starts on the new tokens.
- Audit 2026-12-08: Nest shell live, work continued under task_019/020/023; closed with item_137.
- Finished on 2026-12-08.
- Linked backlog item(s): `item_137_nest_app_shell_on_core_fixtures`
- Related request(s): `req_031_spike_nest_stack_and_app_shape`, `req_040_nest_deck_two_themes_3d_world`, `req_043_nest_design_scope_and_jarvis_3d_hero_option`

# Links
- Request: `req_031_spike_nest_stack_and_app_shape`, `req_040_nest_deck_two_themes_3d_world`, `req_043_nest_design_scope_and_jarvis_3d_hero_option`
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
