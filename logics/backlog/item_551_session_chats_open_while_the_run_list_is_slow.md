## item_551_session_chats_open_while_the_run_list_is_slow - Session chats open while the run list is slow
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95
> Confidence: 90
> Progress: 90
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-23 14:49:09

# AI Context
- Summary: A slow run list never blocks a session chat or empties Desk. Nest says how old the runs are, and the read of the run list asks git only about what moved.
- Keywords: dispatch, stale, desk, session chat, conversation, crow-runs, git facts, refresh, time-out
- Use when: working on the `dispatch` section of crow-core, the read of `crow runs json`, or how Desk shows old data.
- Skip when: the work is about the land stage or the row states of a landing.

# Problem
Seen on 2026-12-23 under load:
- `crow runs json` took more than its 20 s limit. Core marked the run list stale and refused every session chat with the raw error.
- Each read asked git again about every finished run, with hundreds of child processes one after the other.
- A read past its limit did not return until its child processes ended, and those kept adding load.

# Scope
- In:
  - The git answers per finished run, kept in `run-git-facts.json` until the refs of the repo or the code change.
  - The `dispatch` view of core: last good data, one refresh at a time, killed children on a time-out.
  - The line in Desk that says how old the runs are.
- Out:
  - The land stage, the row states and the Inbox.
  - The zeros on the phone Desk: see Notes.

# Acceptance criteria
- AC1: When the dispatch refresh times out, a session chat still opens, also for a session the last view lacks and on a core that never loaded the runs.
- AC2: Desk keeps the last known rows. It never shows 0 for runs that never loaded.
- AC3: Nest says "Updating, runs as of HH:MM". The raw error goes to the core log only.
- AC4: A second read of the run list asks git nothing per finished run while no ref moved. A move of main or of the run's worktree asks again.
- AC5: Two refreshes never run at once. A timed-out read leaves no child behind, and a read cut short keeps the answers it already had.
- AC6: Stop and the other controls of a run still refuse a stale view.

# AC Traceability
- AC1 -> `internal/api/live.go`, `internal/api/conversation.go`, `sessionfile.go`. Proof: `TestChatOpensWhileDispatchIsStale`, `TestChatOpensFromSessionFile`, `TestSessionFile`.
- AC2 -> `src/screens/Desk.tsx`. Proof: `Desk.test.tsx`, "The run list is slow (item_551)".
- AC3 -> `internal/api/live.go`, `internal/api/refresh.go`, `src/screens/Desk.tsx`. Proof: `TestStaleTextIsPlain`, `Desk.test.tsx`.
- AC4 -> `git_facts` in `bin/crow-runs`. Proof: `test_a_second_read_asks_nothing_per_run`, `test_a_move_of_main_or_of_the_runs_worktree_asks_again`.
- AC5 -> `internal/api/refresh.go`, `scriptFetch` in `serve_cmd.go`, `git_facts`. Proof: `TestOneRefreshAtATime`, `TestScriptFetchTimeoutKillsChildren`, `test_a_read_cut_short_keeps_what_it_learned`, `test_a_held_signals_lock_does_not_block_the_feed`.
- AC6 -> `freshAgent` in `internal/api/live.go`. Proof: `TestStaleTextIsPlain`, which also asks for a stop on a stale view.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_094_butler_fixes_after_the_22_december_review`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: A session chat is how the owner answers an agent.

# Notes
- Branch: `mission/fix-stale-dispatch`, not landed. Checked by tests and by reads with the facts file outside the live state folder. No live check yet.
- Measured on 61 finished runs at low load. Before: 2.78 s then 2.24 s, 478 child processes each. After: 1.32 s with 494 on an empty cache, then 0.63 s with 21. Both versions gave the same rows. The new code was not measured under the load of the incident.
- Phone Desk zeros: the times point to another cause. The phone was on `/desk?failed=1`, opened by the Desk badge, and that filter sets the other panes to 0. Left as it is.
- After landing: rebuild and restart crow-core, rebuild Nest.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
