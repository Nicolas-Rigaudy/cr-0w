## item_497_nest_mission_row_steer_box_work_strip - Nest shows one mission row with its kind and lets the owner talk to a running mission
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 95%
> Confidence: 90%
> Progress: 0%
> Complexity: High
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Nest Desk shows one row per mission (kind tag, round, cost so far, attempts folded inside) and the mission detail composer steers a running mission. Built from the approved boards only. The Work strip was dropped (owner, 21 Dec).
- Keywords: nest, desk, mission row, kind tag, round, cost, attempts, steer, mission composer
- Use when: building the Nest side of the kinds rework.
- Skip when: core data (items 494 to 496).

# Problem
- Desk creates two rows per mission (mission and run), shows no kind, and offers no way to orient a running mission.

# Scope
- In:
  - Approved boards (owner, 21 Dec, vault `Research/nest-queue-flow/item497/`, decisions in `design-notes.md`). Build from these only, no new mockup round:
    - Mission row: `mission-row/mission-A.png` (folded, default) and `mission-row/mission-C.png` (attempts unfolded).
    - Steer: `steer/steer-A.png`.
  - Desk mission row (board A), from the item_494 units: neutral kind code tag (research, plan, design, build, review, write, repair) in the sub line before the project, then `round n/cap` and `$cost / budget`. The time column holds the age over a `n attempts ▸` link. Pipeline and run children no longer get their own rows. Sessions keep their row with a live tag.
  - Attempts folded by default. The `n attempts ▸` link unfolds them as child rows (board C): FAIL or RUN tag, `round n · outcome · $cost`, age.
  - Mission detail: kind tag in the meta line (`repair · mission · cr-0w · normal depth`), facts gain round `2 of 4`, cost `$1.80 of $5`, attempts.
  - Steer = talk to the mission (board A, owner note: "just let me talk to a mission basically"). The detail composer is live on a running mission, placeholder `Steer: the mission reads it at round n`, button `Steer`, posting to the item_495 endpoint. The note sits in the chat with a QUEUED tag and `lands at round n` until the round reads it, then READ. While a note waits, the mission row shows a STEER line with the note under its title.
  - Mouse first, everything that overflows scrolls (Nest rules). Built one screen at a time, each compared with its board before the next.
- Out:
  - Live terminal attach.
  - A new theme.
  - Work strip on Projects (owner rejected it, 21 Dec). Weak kinds reach the owner through the supervisor instead (item_496).

# Acceptance criteria
- AC1: Desk shows one row for a mission with two runs, with its kind, round and cost (browser walk on the tailnet build).
- AC2: A steer note typed in the mission detail composer shows QUEUED, then reaches the next round's brief and shows READ.
- AC3: The attempts link unfolds the attempts under the mission row and folds them back.
- AC4: Each screen matches its approved board (compare shots in the vault); merged, pushed to main, built and live.

# AC Traceability
- request-AC4 -> AC1, AC3. request-AC5 -> AC2. Proof: walk on the live build.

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
- Rationale: Last step; waits on core data (items 494, 495). Boards approved 21 Dec.

# Notes
- Read `local/owner-prefs.md` first.
- Read `local/prefs/design.md` and `local/runbooks/design-toolkit.md` before the boards.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
