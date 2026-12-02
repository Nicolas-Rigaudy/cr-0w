## item_335_agent_state_from_cdx_agents - Agent state from cdx agents
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Owner: crow
> Indicators reviewed: 2026-12-02 11:51:44

# AI Context
- Summary: crow-runs reads the agent state cdx hooks write (working, waiting, done, failed, limit) for each session's launch; crow-sessions lists limit records with their reset time without a transcript scan; deck, core and Nest show the new states.
- Keywords: agent, state, cdx, agents
- Use when: changing how agent rows get their state, the limit rescue rows, or the state words in deck, core lanes and Nest.
- Skip when: changing cdx hooks themselves (cdx repo).

# Problem
- Deck and Nest infer state from /proc and transcripts; limit-cut sessions are found after the fact.

# Scope
- In:
  - Turn on `--agent-state` for all accounts.
  - crow-runs agent rows and crow json read `cdx agents --json`; /proc stays only for pids and cwd.
  - crow rescue and the sessions section use the limit state and reset_at.
- Out:
  - Nest visual changes beyond showing the new states.

# Acceptance criteria
- Deck and Nest states match `cdx agents` for a live working, waiting and done session.
- A limit-cut session appears in the sessions section with its reset time without a transcript scan.

# AC Traceability
- request-AC2 -> This backlog slice. Proof: implemented in 6c007e4 and 7278434; `tests/test_cdx_agent_state.py` covers all five cdx states in crow-runs and a limit row in crow-sessions from a cdx record with no limit event in the transcript; `TestAgentRowsCdxStates` (deck), `TestAgentsCdxStates` (core) and `agentState.test.ts` (Nest) cover the display; a live crow-runs check showed done, waiting/idle_prompt and working from cdx on running sessions.

# Implementation notes
- `--agent-state` needs no change: `launch.notify: true` is on for all 5 accounts and installs the hooks (cdx `provider_runtime.py`). No account setting was touched.
- Join key: each Claude process carries `CDX_AGENT_PID`; `crow_lib.cdx_agent_record()` reads `state/agents/launches/<account>@<pid>.json`, then `<account>.json` when its pid matches. /proc stays for pid, cwd and the join env.
- An open permission prompt still wins over the cdx state (waiting). Without a record the /proc guess stays (`state_source: proc`).
- `crow_lib.cdx_reset_epoch()` turns cdx `reset_at` ("Dec 8 07:00", HH:MM, ISO, epoch) into epoch seconds.
- crow-sessions merges cdx limit records with transcript entries by conversation id; crow-relaunch shows "back <day HH:MM>".
- Deck and core: limit = paused (Runs group, back HH:MM), failed = needs with the reason, done = done (lanes: Idle).
- Nest: `agentNeeds` (waiting, setup, failed) and `agentSaid` in `data/live.ts`.

# Caveats
- An Esc-interrupted turn may leave cdx on working until the next hook fires.
- cdx turns an idle session into waiting/idle_prompt after about 60 s: it then shows as needs.
- A cdx limit row needs a live process or a transcript file to name its conversation id.
- Headless runs use cdx state only when their launch wrote a record.

# Validation
- `python -m pytest -q tests`: 1234 passed; `test_module_inventory::test_every_piece_has_a_known_brick` fails on the portfolio pin route from 0552ae4, unrelated.
- `go test ./...` in tools/crow-deck and tools/crow-core: ok. Nest `tsc --noEmit` clean, `vitest run`: 519 passed.
- `logics-manager review check`: 0 hits. `bin/crow-check` leak hits are in files this item did not touch.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_010_crow_multi_agent_channel`
- Architecture decision(s): (none yet)
- Request: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`
- Primary task(s): `task_036_orchestrate_the_crow_multi_agent_channel`

# Priority
- Priority: Medium
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
