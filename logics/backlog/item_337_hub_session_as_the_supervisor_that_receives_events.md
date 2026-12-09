## item_337_hub_session_as_the_supervisor_that_receives_events - Hub session as the supervisor that receives events
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 85%
> Progress: 100%
> Complexity: High
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-09 13:28:44

# AI Context
- Summary: crow-core hub-feed pushes run, signal, stall, limit and review events to the cdx vision session (the hub, else its hub-ranked fallback) as crow-core:<event> messages; the hub triages them per runbooks/hub-events.md.
- Keywords: hub, session, supervisor, receives, events, cdx vision, hub-feed
- Use when: changing what reaches the hub session unasked, or how the hub reacts to it.
- Skip when: run dispatch or signals inside a run (item_336).

# Problem
- The hub learns about runs, limits and review comments only when the owner asks or a brief runs.

# Scope
- In:
  - Hub launch sets `cdx vision --set` to its account and `--fallback` from the accounts.yaml hub rank.
  - crow-core resolves `cdx vision --resolve` and sends one labelled message per event: run finished, signal, stall, limit hit, new review comment on the owner's MR.
  - Rate limit and batching so the hub is not flooded; quiet hours follow the owner rhythm.
  - Hub instructions: how to triage an event (dispatch, ask the owner, ignore) within the autonomy rules.
- Out:
  - New event sources beyond the five listed.

# Acceptance criteria
- A scratch run finishing produces one message in the hub session labelled with its source, and the hub acts or files it.
- With the hub account out of quota, the event reaches the fallback session.
- No event triggers an action that needs owner approval without asking.

# AC Traceability
- request-AC5 -> This backlog slice. Proof: A scratch run finishing produces one message in the hub session labelled with its source, and the hub acts or files it.
- AC1 (scratch run -> one labelled message, hub acts or files): `tools/crow-core/internal/hubfeed` `TestRunFinishedOneLabelledMessage` (run.running + run.done -> exactly one `crow-core:run-finished` message to the vision target, not re-sent next pass); `bin/crow-runs` `record_run` now logs the event for runs without a Logics ref too (`tests/test_crow_hub_supervisor.py::test_unlinked_run_still_logs_event`); triage table in `runbooks/hub-events.md`, pointed at from CLAUDE.md. Live proof 2026-12-09: merged (5ac6550), crow-core restarted, `crow-accounts vision rk1` (fixed to 2 calls: cdx takes one flag per call); run 40eb20b5 ending produced one `[crow-core:run-finished]` channel message in the hub session, which triaged it. Run 14410012 then delivered a `crow-core:signal` and a `crow-core:run-finished` live.
- AC2 (hub out of quota -> fallback): `crow hub` runs `crow-accounts vision <account>` = `cdx vision --set <account> --fallback <allowed accounts by hub rank>` (`test_vision_sets_holder_and_hub_ranked_fallback`, `test_crow_launch_pick.py::test_the_hub_passes_the_hub_scope`); cdx resolves the fallback when the holder is out_of_usage; the feed sends to whatever `cdx vision --resolve` names and keeps the queue when none resolves (`TestFallbackTargetAndNoTarget`).
- AC3 (no owner-only action without asking): every event is an agent message labelled `crow-core:<event>`; `test_core_event_message_carries_no_approval` shows each label followed by a push gives `agent_approval -> ("push", label)`, so crow-hub-guard asks the owner. The runbook lists owner-only actions under "Ask the owner".
- Rate and quiet hours: `TestBatchAboveBurst`, `TestRateLimitHoldsQueue`, `TestQuietHoursHoldQueue`, `TestFirstPassSetsCursorsOnly`, `TestSendFailureKeepsQueue`.
- Branch: `item-337-supervisor` (not merged; stays In progress until it lands on main).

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
| 2026-12-09T12:08:16.832160+00:00 | cdx | b72f0d192f1f4656b0ae0918002c5102 | supervisor event feed (item_337) | succeeded |  | built on branch item-337-supervisor: hubfeed package + serve wiring, crow-accounts vision, runbook; go test 433 pass, pytest 1186 pass (6 failures: 4 env-only in module_inventory/nest_fixtures, 2 fixed) |
