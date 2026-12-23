## item_527_matcher_shares_slots_across_projects - Matcher shares slots across projects
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95%
> Confidence: 90%
> Progress: 90%
> Complexity: High
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The tick picks the first item that fits and shares slots by project weight and hours.
- Keywords: matcher, stride, weights, hours, file areas, event kicks
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- Autopilot starts one item per project per tick and stops at the first that does not fit.

# Scope
- In:
  - Skip ahead over the first 10 candidates per free slot. Under 20% room only Low items start.
  - Stride scheduling with weights work 4, cr-0w 3, archeotech 2, other personal 1; work hours Monday to Friday 08:30 to 19:00.
  - Two items of one repo run together only on disjoint file areas.
  - Budget and model by kind and Complexity.
  - Four event kicks: Inbox answer, land finished, account reset reached, Logics change on an open project.
- Out:
  - A faster tick. The 2 minutes stay as a fallback.

# Acceptance criteria
- AC1: Shares over a simulated day match the weights and hours.
- AC2: An item that does not fit is skipped and its expected start is given.
- AC3: Each kick starts a tick at once.

# AC Traceability
- AC1 -> this item. Proof: the day simulation in `tools/crow-core/internal/autopilot/matcher_test.go`: 4:3:2:1 in work hours, no work start outside them.
- AC2 -> this item. Proof: `TestSkipsWhatDoesNotFitAndGivesItsStart` (matcher), the `fit` tests in `tests/test_crow_launch_limits.py`, `TestAutopilotViewShowsTheWaits` (API).
- AC3 -> this item. Proof: `tools/crow-core/kick_cmd_test.go`: one test per event, and one that a kick runs the passes at once.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_093_queue_flow_one_code_queue_and_a_daily_groomer`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Queue flow step 5 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.

- Branch: `mission/slot-sharing`, not landed. Runbooks: `core-service.md` (matcher, shares, kicks), `roadmap-upkeep.md` (`Kind`, `Touches`).
- After landing: `crow-core autopilot weight <project> <n>` for the shares that differ from the defaults (work 4, others 1), since the engine names no project.
- Not proven: the kicks on the live core, and the shares over a real day.

# Dependencies
- `item_526_account_slots_owner_reserve_and_day_share`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-23T14:47:58.883439+00:00 | cdx | 6f481952f3b94b6a9848d19ff57ef662 | slot-sharing | succeeded |  |  |

