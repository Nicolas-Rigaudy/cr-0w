## item_255_butler_hears_when_delegated_runs_and_sessions_finish - Butler hears when delegated runs and sessions finish
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: When a run or repo session the butler started ends (done, failed, blocked, waiting on a question), core posts a notice into the butler conversation; the butler reads the report and tells the owner in Nest with the next step.
- Keywords: butler, run finished, notice, inbox, orchestrator, follow-up
- Use when: delegated work ends and nobody hears about it.
- Skip when: run summaries for the runs tab (item_149).

# Problem
- Nothing reports a finished run to the butler today. The hub rule is "after every dispatch, wait on the run and report it unprompted"; the butler has no way to follow it, so an orchestrator would lose track of its own work.

# Scope
- In:
  - Core records which conversation started each run, session or mission.
  - On a state change to done, failed, blocked or needs-answer, core queues a system turn in that conversation with the run id, state, cost and the report path; the butler turn runs when the conversation is idle (never mid-turn) and its reply lands in the Nest chat.
  - Batching: several notices within a minute go in one turn.
  - Decisions the report asks for come out as answer buttons (item_253 rows).
- Out: runs not started by the butler (the brief covers them).

# Acceptance criteria
- AC1: A run started from the chat ends; within 1 minute the chat shows a short report and the next step, unprompted.
- AC2: A run that asks a question shows the question in the chat with answer buttons.
- AC3: Two runs ending together give one turn.

# AC Traceability
- request-AC4 -> AC1 to AC3. Proof: fake run state change in a core test; live check with a oneshot run.

# Decision framing
- Product framing: Not needed
- Architecture framing: Needed if notices go through the inbox instead of a conversation queue (adr_001).

# Links
- Request: `req_065_nest_butler_is_the_cr_0w_hub_and_queued_missions_start_on_their_own`
- Architecture decision(s): `adr_001_core_missions_and_inbox_architecture`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: an orchestrator that cannot see results is the same gap as today.

# Delivery
- Core records the runs and missions the butler starts: a dispatch_run or mission_new call, or a `crow dispatch` / `crow mission new` shell call, adds the returned id to the conversation meta (`watch`).
- `WatchButler` (internal/api/butler_watch.go) reads the work feed every 10 s. Done, failed and needs changes wait 20 s, then go out as one `[core · notice]` turn: one line per item with project, label, cost, commits and `crow report <id>`. The turn is queued when the butler is busy. Missions carry Open mission / Open inbox chips.
- The persona tells the butler to read the report and answer in two or three lines with the next step, and never to start work from a notice. It also says to run one plain command per shell call. `cd` joined the read verbs: a chained `cd && crow report` was refused in the live check.
- Proof: core tests `TestWatchBatchesEndedRunsIntoOneTurn` (AC1, AC3), `TestNoticeOfAWaitingMission` (AC2 chips), `TestStartedWorkIsWatchedAndNoticesQueue`, `TestStartedIDs`. Live, 2026-12-01: run ea66c819 (godot, `date`) ended 16:45:41Z, the notice landed at 16:46:07Z and the butler replied unprompted at 16:46:17Z.
- Limits: repo sessions are not watched (session_new returns a tmux name, the feed keys sessions by pid). Answer buttons for a run's question come with item_253; until then the notice says what waits and links the inbox.

# Notes
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
