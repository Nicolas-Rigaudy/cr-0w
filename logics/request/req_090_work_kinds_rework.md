## req_090_work_kinds_rework - Work kinds rework: one kind file, research with the web, one Nest row per mission
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 95
> Confidence: 88
> Complexity: High
> Theme: workflow
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.
> Indicators reviewed: 2026-12-21 17:58:54

# AI Context
- Summary: Rework how runs, sessions and missions are typed. One kind file per kind holds tools, bash rules, MCP, network, model, budget and preamble. Research runs get web search. Budget follows preflight depth. Nest shows one row per mission with its kind and lets the owner talk to a running mission. A kind scorecard flags the kinds that need work; the supervisor tells the owner.
- Keywords: mission kind, run kind, RUN_SANDBOX, kind yaml, research, web search, budget, depth, nest desk, mission row, steer, scorecard
- Use when: changing what tools, model or budget a run gets, how Nest lists missions, or how work is reported per kind.
- Skip when: the queue file, matcher and land stage (queue flow steps 3 to 8, other requests).

# Needs
1. One source per kind. Run tools live in `RUN_SANDBOX` (`bin/crow_lib.py`), model and budget in `RUN_KINDS` and in the mission kind yamls (`logics/specs/req_037_run_contract/kinds/`). Two systems name the same work differently (task vs build, review vs review). A kind file must hold tools, bash rules, MCP servers, network, model, budget and the short preamble. `mech` becomes a model choice on `build`.
2. Research with the web. The research kind maps to the `review` sandbox (dispatchFor in `tick.go`): no WebSearch, and `share/risky-actions.json` denies WebFetch in every run. A research run gets WebSearch and WebFetch, a scrubbed environment and no MCP.
3. Budget from depth. Research is capped at 5 USD whatever its preflight depth. Depth quick, standard and thorough set 2, 5 and 15 USD. The Start card can override.
4. One Nest row per mission. Desk lists a mission and its run as two rows, neither with the kind. One row per mission: kind badge, round, cost so far, runs as attempts inside the row. Sessions keep their own row with a live badge.
5. Steer. A running mission reads the owner's answers only at round boundaries. `crow steer <mission> "text"` and a Steer box append a note the mission reads at its next round.
6. See and improve. One weekly table per kind (success rate, mean cost, owner corrections). Kinds below the line are flagged and the supervisor posts an Inbox note. No Work strip in Nest (owner, 21 Dec).

# Context
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`, section "Runs, sessions, missions and kinds", points 1 to 6. This request is queue flow migration step 2 plus the Nest and reporting parts of the same section.
- Owner decisions already taken (21 Dec Inbox ask): research runs get WebSearch and WebFetch, scrubbed, no MCP. Run slots and caps belong to the matcher (queue flow step 5), not here.
- Builds on: the mission kind contract (req_037), kind file loading in core (item_104, done), sandboxed runs with tools per kind (item_077, done), chat inside a run from Nest (item_177, done: it sends to parked missions and live sessions, never to a running headless mission), core ops lanes with week totals (item_257, done), model per role (item_434, in progress), kind overrides in `local/` (item_117, draft).
- Nest screens follow the Nest design system rule: no screen is built before its board is approved. The boards come from the queue flow Nest design mission (owner decision, 21 Dec).
- Owner corrections in the weekly kind table count dig answers, answers that change a plan or report after round 1, review-fix rounds and retro corrections tied to the run (owner decision, 21 Dec).

# Acceptance criteria
- AC1: Every run and mission gets its tools, bash rules, MCP, network, model, budget and preamble from one kind file. `RUN_SANDBOX` and `RUN_KINDS` are gone.
- AC2: A research mission can search and fetch the web and has no MCP and no secrets in its environment.
- AC3: A research mission's budget matches its preflight depth.
- AC4: Nest Desk shows one row per mission with its kind, round and cost; its runs are attempts inside the row.
- AC5: The owner can steer a running mission from the CLI and from Nest; the next round reads the note.
- AC6: The weekly rollup has a per-kind table with flagged kinds; a flagged kind reaches the Inbox through the supervisor.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Companion docs
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- `bin/crow_lib.py` (`RUN_KINDS`, `RUN_SANDBOX`, `sandbox_settings`, `run_flags`, `RUN_FOOTER`)
- `logics/specs/req_037_run_contract/kinds/`
- `tools/crow-core/internal/mission/tick.go` (dispatchFor)
- `tools/crow-core/internal/project/project.go` (KindDirs)
- `share/risky-actions.json`
- `tools/nest/src/screens/Desk.tsx`

# Backlog
Execution order (each line waits on the lines above it unless marked parallel):
1. `item_490_kind_files_carry_tools_and_run_rules`: kind files carry tools, bash, MCP, network and preamble; both loaders read them.
2. `item_491_dispatch_kinds_become_kind_files`: dispatch kinds move to kind files, `mech` folds into `build`, `RUN_SANDBOX` retires. Needs item_490.
3. `item_492_research_runs_get_web_search`: research gets the web. Needs item_490.
4. `item_493_research_budget_follows_preflight_depth`: budget from depth. Needs item_490; parallel with item_492.
5. `item_494_core_serves_one_unit_per_mission`: core API with one unit per mission. Parallel with lines 1 to 4.
6. `item_495_steer_a_running_mission`: `crow steer` and the core endpoint. Parallel with lines 1 to 4.
7. `item_496_kind_scorecard_per_project_and_week`: scorecard in code and the weekly table. Needs item_494.
8. `item_497_nest_mission_row_steer_box_work_strip`: the Nest screens. Needs items 494, 495, 496 and the boards approved by the queue flow Nest design mission.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
