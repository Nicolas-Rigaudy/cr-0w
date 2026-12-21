## item_497_nest_mission_row_steer_box_work_strip - Nest shows one mission row with its kind, a Steer box and a Work strip per project
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: High
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Nest Desk shows one row per mission (kind badge, round, cost so far, attempts folded inside), a Steer box on the row, and a Work strip on each Projects card. Built from approved boards only.
- Keywords: nest, desk, mission row, kind badge, round, cost, attempts, steer box, projects card, work strip
- Use when: building the Nest side of the kinds rework.
- Skip when: core data (items 494 to 496).

# Problem
- Desk creates two rows per mission (mission and run), shows no kind, and offers no way to orient a running mission.
- The Projects page shows no recent work by kind.

# Scope
- In:
  - Boards first: the mission row, the Steer box and the Work strip get boards in the Nest design system, approved by the owner, before any build. They come from the queue flow Nest design mission (owner decision, 21 Dec plan answer), which runs before any Nest screen of the queue flow. That mission takes these three screens as inputs; this item builds from its approved boards and runs no mockup round of its own.
  - Desk: one row per mission from the item_494 units: kind badge (research, plan, design, build, review, write, repair), round of cap, cost of budget, attempts folded under the row. Sessions keep their row with a live badge.
  - Steer box on a running mission row, posting to the item_495 endpoint; the sent note shows in the row.
  - Projects card: Work strip from the item_496 endpoint, last 7 days by kind, cost and outcome; a flagged kind is marked.
  - Mouse first, everything that overflows scrolls (Nest rules). Built one screen at a time, each compared with its board before the next.
- Out:
  - Live terminal attach.
  - A new theme.

# Acceptance criteria
- AC1: Desk shows one row for a mission with two runs, with its kind, round and cost (browser walk on the tailnet build).
- AC2: A steer note typed in Nest reaches the next round's brief.
- AC3: Each Projects card shows its Work strip; a flagged kind is visible.
- AC4: Each screen matches its approved board (compare shots in the vault); merged, pushed to main, built and live.

# AC Traceability
- request-AC4 -> AC1. request-AC5 -> AC2. request-AC6 -> AC3. Proof: walk on the live build.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_090_work_kinds_rework`
- Primary task(s): (none yet)
- Depends on `item_494_core_serves_one_unit_per_mission`, `item_495_steer_a_running_mission`, `item_496_kind_scorecard_per_project_and_week`.
- Related: `item_443_start_card_centred_popup` (Ready), `item_177_chat_inside_any_session_or_mission_run_from_nest` (done).

# Priority
- Priority: Medium
- Rationale: Last step; waits on core data and on the boards approved by the queue flow Nest design mission.

# Notes
- Read `local/owner-prefs.md` first.
- Read `local/prefs/design.md` and `local/runbooks/design-toolkit.md` before the boards.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
