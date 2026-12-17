## item_318_runs_post_progress_to_the_inbox_and_show_live_in_nest - Runs post progress to the inbox and show live in Nest
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A running run posts short progress items (started, blocked, needs you, done) to the inbox, and Nest shows its terminal live with a Take control button.
- Keywords: run, progress, inbox, live, terminal, nest, take control
- Use when: changing how runs report or how Nest shows a running run.
- Skip when: review runs (they have their own page).

# Problem
- A run speaks only when it ends. Dots shows progress and lets the user open its computer live.

# Scope
- In:
  - Runs append progress events; core turns blocked, needs-you and done into inbox items (FYI for started and done).
  - Nest run page streams the run's terminal output read-only, with Take control from item_103 when it is built.
- Out:
  - Typing into a headless run from Nest.

# Acceptance criteria
- AC1: A run that blocks or ends leaves an inbox item within a minute.
- AC2: Nest shows a running run's output live and stops streaming when it ends.
- AC3: Go and vitest tests; shots laptop and phone.

# AC Traceability
- req_074 AC4 -> this slice.
- AC1 -> covered by item_457 (owner rule: signals and progress show on the run, never in the Inbox). Proof: item_457 tests `TestSignalsStayOutOfInbox`, `TestRunOpenQuestion`.
- AC2 -> core `GET /api/runs/{id}/conversation`; Nest run target. Proof: `TestRunConversation` (Go), `run targets (item_318)` in conversation.test.ts, `ended run transcript (item_318)` in Desk.test.tsx.
- AC3 -> Go and vitest above. Shots not taken yet.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed
- Design: mock the live run view and get the owner's OK before building.

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_074_dots_inspired_crow_reaches_the_owner_and_works_while_idle
- Primary task(s): (none yet)
- Related: item_103_take_control_of_a_mission_as_a_logged_manual_gesture

# Priority
- Priority: Medium
- Rationale: Makes background runs trustworthy without the terminal.

# Notes
- Inspired by Dots "Open your Dot's computer".
- Owner rule (item_457, 2026-12-15): signals and progress never show in the Inbox as asks. Progress shows live on the run in Nest; only real questions reach the owner. AC1 reads as "shows on the run within a minute": item_457 already puts each run signal on its run (Desk, Ops) and a run with an open question in Desk "needs you". The run-finished event reaches the hub. No inbox item is added here.
- 2026-12-16 build on branch `item-318-run-progress`, not merged. Commit e7c06c7a.
  - Core: `GET /api/runs/{id}/conversation` reads one dispatch run's transcript by run id (`crow-runs conversation --run`), live or ended. Bad ids get 400 before the script runs. Listed in modules/core-api.yaml.
  - Nest: `ChatTarget` gains `{ run }`. A live run keeps reading through its pid every 3 s; when it ends, the Desk Transcript tab switches to the run target, read once, no polling (stops streaming). The ended run chat is read only ("A run takes no messages").
  - Tests: go test 505 passed; Nest typecheck ok, vitest 764 passed; pytest 1584 passed, 7 failed. The 7 fail on main too: test_crow_isolation continuing run, test_crow_launch_pick (3), test_crow_threads daily, test_module_inventory (GET /api/stream, /api/autopilot), test_nest_settings engine names.
  - Design gate: the build reuses the approved session chat look, no new screen. Open question to the owner (Inbox ask 20261216-005000-ae8ce4): Ops run report gets a link to the Desk transcript (recommended) or an inline transcript (needs a mock first).
  - Skipped: Take control (item_103 is still Draft). Shots laptop and phone (AC3) not taken. "Started" progress items: the run row already shows its state and last action live.
  - Remains: owner answer on the Ops placement, then that part and the shots; land the branch on main, then close.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-16T00:39:19.427062+00:00 | cdx | 4c7497a8d91645d78e769bf6a597587c | item-318-run-progress | running |  |  |

# R1 landing 2026-12-16
- Merged to main by 1a806a54.
- Owner pick 2026-12-16 (Inbox): embed the transcript in Ops. Left: build that, then the shots.
- 2026-12-16 roadmap driver (road_003 R1): stays open: the owner's pick (inline Ops transcript) is still to build (road_003 R1).
- 2026-12-17 owner decision (relayed from the hub): no live transcript in Ops. The 12/16 Inbox pick is reversed and the Ops branch `item-318-ops-transcript` (b77cd40d) is not landed and is deleted. The transcript stays on the Desk Transcript tab, landed by 1a806a54 (AC2). AC3 shots: no new screen ships here, the Desk chat look is the approved one. Closed on that basis.
