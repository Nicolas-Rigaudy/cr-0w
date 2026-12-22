## item_405_motion_layer_desk - Motion layer on the Desk screen
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Gate: owner
> Understanding: 90%
> Confidence: 85%
> Progress: 20%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 10:10:49

# AI Context
- Summary: Put the picked effects on the Desk screen.
- Keywords: motion, layer, desk, screen
- Use when: Desk motion integration.
- Skip when: Other screens.

# Problem
- The owner lives in Desk. Picked effects (B1, B2, E1-E3, F1, G1-G2, H1-H2, work scenes) belong on its session cards.

# Scope
- In:
  - Map each picked effect to its real Desk signal, mock the screen first, then build.
  - Motion level **live** (ask 20261209-003826-325b02). The Lab page mock is not Desk (owner: "random boxes put together"): read `tools/nest/src/screens/Desk*.tsx`, keep its layout and components, add motion only.
  - Step 1 is an annotated 2D sketch (real Desk screenshot + pins: effect -> block -> signal), posted as a crow ask. Build only after the OK.
- Out:
  - Inbox and other screens.

# Acceptance criteria
- AC1: Owner approves a mock against the board before the build.
- AC2: Effects run on live data, scroll audit passes, live on the tailnet.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.
- request-AC2 -> This backlog slice. Proof: promotable backlog item.
- request-AC3 -> This backlog slice. Proof: delivery chain includes a task-ready backlog item.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_036_fun_layer_for_crow
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Dependencies: After items 401, 402 and 404. One screen at a time: Inbox waits for the owner's OK on Desk.
- Execution order: 402, 401, 403 (parallel), 404, 405, 406.
- Build (step 2): branch `desk-live`, four commits (page entry, rows, detail and session card, header and rail). Not landed yet: the run could not fetch origin to rebase before the push to main.
- Frames: vault `CR-0W/Research/nest-motion/desk-live/built/` (`built-<theme>.png` sheets, script in `src/built.mjs`).
- TODOs left in code: pin 17 context bar waits on item_297 (`context_tokens`); pin 7 wire covers parent/child only until an interactions feed exists; pin 23 rail eyes on the selected row (RailHead has no look target); Settings has no calm-motion control (localStorage `nest.motion=calm`).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-09T09:39:37.633601+00:00 | cdx | 7bedf6683a10467c9586adb6e62c2372 | Desk live motion build (item_405) | succeeded |  |  |

# Notes 2026-12-09
- Desk live build v1 rejected and taken off main (kept on branch `desk-live-v1`). Restart under the motion design system (item_404): shared page motion first, then shared primitives, then Desk-specific effects one by one on a preview, live only after OK.

# Build plan 2026-12-10 (owner approved the Desk map ask 20261209-151554-660734, A8 ask 20261209-154231-c86b9f, roaming head ask 20261210-084558-a38b30)
One commit per effect, all under the calm setting (off for no-motion). Live after each step; one recording ask at the end.
1. B1 pulse dot: a Moving row's status badge breathes while `state=working`; stops on idle. Signal: Agent.state.
2. C1 beacon: a row that needs you (agentNeeds) sends one slow ring, then holds a steady glow; replays only when the prompt id changes.
3. G1/G2 outcome: a row whose state turns done or failed flashes once green or red, then settles.
4. E1 quota meter: header account meters ease to the new value instead of jumping.
5. D1 ticker: header counters (Ops, Inbox badges) roll to the new number.
6. A8 fold row: in the chat transcript, a working session shows an open `.tf` row titled verb + file from last_action, with the agent scene inline on the chat background (no card); it leaves on idle.
7. I1 wires: a wire down the right edge of the list links a parent session to the children it opened (`children` section, item_411); a packet runs along it on each child event.
8. Roaming head (rail folded): the real GL head mounted at body level, nothing behind it (no backing, glow or shadow). It flies to each new event and acts it out: failed run = fail face and brace, MR or ask needing you = points + ask tilt, Inbox ask = points at Inbox. Ring on the target row, no text. Hover = think, click = wave and open the rail chat. It moves only on a new event; between events it stays put: near the Moving block while sessions run, bottom right when nothing runs (owner 2026-12-10). Mock: tools/nest/.tmp/roam2-mock.mjs, vault desk-plan/hero-fold/roam3.webp.
Deferred (no signal yet): E2 context bar waits on item_297 (context tokens per session). A7c radar waits on a subagent count per session (not recorded today).
Follow-up (owner 2026-12-10, not in this plan): the Moving pane's CI pipeline row reads like a background run and opens empty. Mock a separate pipeline block or a pipeline icon/tag, and its detail, as an ask after step 8.
Status 2026-12-10:
- E2 context bar still waits on item_297 (Ready, 15%). crow-runs already records `context_tokens` per session; the bar is not built.
- A7c radar is unblocked: crow-runs reports `subagents_active` on agents (subagent transcripts written in the last 60 s). Not built yet.
- Pipeline row: Inbox ask 20261210-143856-8ecbb1 sent with three boards (vault Research/nest-motion/pipeline-row/). Build waits on the answer.
- Pipeline row answer (2026-12-10): CI tag on the Moving row with small stage dots, the tag stays in every state, stages shown on Desk. The proposed page was rejected. Next: one design pass for the pipeline page and the MR page together (design-notes).

# R1 landing 2026-12-16
- Owner 2026-12-16 (ask 20261216-091325-573259): part built, not finished, continue. Stays In progress; item_406 waits on it.
- 2026-12-16 roadmap driver: back to Ready, motion work parked (road_003 R1); waits for the owner's motion picks.
