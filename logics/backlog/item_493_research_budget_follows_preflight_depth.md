## item_493_research_budget_follows_preflight_depth - Research budget follows the preflight depth
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 80%
> Progress: 0%
> Complexity: Low
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Map the research preflight depth (quick, standard, thorough) to a budget of 2, 5 and 15 USD, overridable from the Start card and `crow mission new --budget`.
- Keywords: research, budget, depth, preflight, quick, standard, thorough, caps, start card
- Use when: changing how a mission's budget is set.
- Skip when: budget for kinds without a depth question.

# Problem
- The research kind caps every mission at 5 USD whatever the depth answer. A thorough study runs out of budget and a quick lookup reserves too much.

# Scope
- In:
  - Kind file: `caps.budget_by: depth` with `{quick: 2, standard: 5, thorough: 15}`; time cap scales the same way (30, 60, 120 minutes).
  - Core applies it when the preflight answer is recorded; a skipped preflight uses `standard`.
  - Override: `crow mission new --budget` and the Start card budget field win over the depth (item_443 Start card).
  - `crow mission show` prints the budget and its source (depth, override, default).
- Out:
  - Budget for other kinds.
  - Learning budgets from past runs.

# Acceptance criteria
- AC1: A quick, a standard and a thorough research mission get 2, 5 and 15 USD in their brief caps (test).
- AC2: An explicit `--budget 8` wins over the depth (test).
- AC3: `crow mission show` names the source; merged to main.

# AC Traceability
- request-AC3 -> AC1, AC2, AC3. Proof: budget from depth.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_090_work_kinds_rework`
- Primary task(s): (none yet)
- Depends on `item_490_kind_files_carry_tools_and_run_rules`.
- Related: `item_443_start_card_centred_popup` (Ready, Start card), `item_113_preflight_questions_per_mission_kind_at_dispatch` (draft).

# Priority
- Priority: Low
- Rationale: Queue flow step 2 or the kinds section of the same note.

# Notes
- Read `local/owner-prefs.md` first.
- The preflight choices are quick, standard and thorough in `research.yaml`. The queue flow note's quick, normal and deep map to them in that order.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
