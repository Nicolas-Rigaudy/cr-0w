## req_091_nest_screen_redesign_pass_home_desk_projects_ops - Nest screen redesign pass: Home, Desk, Projects, Ops
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 16:39:04

# AI Context
- Summary: Build the Nest screen redesigns the owner picked from Inbox boards during the item_497 design pass. One backlog item per approved board.
- Keywords: nest, redesign, home, desk, projects, ops, valve, boards
- Use when: building or grooming an approved Nest redesign board.
- Skip when: the board has no owner approval yet.

# Needs
- The owner asked for redesign options for Home, Desk, Projects and the Ops belt, picked through Inbox asks. Each approved board becomes one build.

# Context
- Boards and decisions: vault `CR-0W/Research/nest-queue-flow/pages/boards/` and `pages/design-notes.md`.
- Owner rules from the pass: keep the approved holo table, ASCII planets and droid; real design-system parts only; no repeated usage info; no wheels; no glow.
- Status 2026-12-22: Desk D4 approved (item_503). Home H6 boarded. Projects P2d and the simple valve rejected; Projects redone from the owner's answers (vault projects-concept.md: overview plus Overview, Plan, Board, Ideas tabs). Valve = plate C with its counter, on the O2 belt and as the per-project autopilot switch. All-projects overview in ask 20261222-130735-97b90c. Desk chat pane in ask 20261222-131015-de52fb.
- Design plan agreed 2026-12-22: vault `CR-0W/Research/nest-queue-flow/sessions/PLAN.md`, nine design sessions in order, one gated item each. Home H6 with chat on the hero panel is approved.

# Acceptance criteria
- AC1: Each approved board has one Ready backlog item that names the board as its source of truth.
- AC2: Builds change only what the board shows and keep today's functions.
- AC3: Each build is live on the tailnet URL before its item closes.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Companion docs
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- `logics/backlog/item_497_*` (queue flow design pass)
- `local/prefs/design.md`

# Backlog
- `item_501_nest_hero_droid_claw_tips_in_one_tone`
- `item_503_desk_detail_header_with_project_planet_and_activity_strip`
- `item_510_theme_rule_check_for_nest_design_boards`
- `item_511_design_session_1_desk_chat_pane_controls`
- `item_512_design_session_2_valve_switch`
- `item_513_design_session_3_all_projects_page`
- `item_514_design_session_4_project_overview_tab`
- `item_515_design_session_5_project_board_tab`
- `item_516_design_session_6_project_plan_tab`
- `item_517_design_session_7_ops_belt`
- `item_518_design_session_8_ops_timeline`
- `item_519_design_session_9_project_ideas_tab`
- `item_547_build_the_valve_switch_on_projects_and_ops`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
