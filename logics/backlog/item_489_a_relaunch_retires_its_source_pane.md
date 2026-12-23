## item_489_a_relaunch_retires_its_source_pane - A relaunch retires its source pane
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95%
> Confidence: 90%
> Progress: 90%
> Complexity: Medium
> Theme: core
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: `crow runs relaunch` moves a conversation to another account but leaves the source pane alive with Claude Code's "continue automatically at reset". At the reset the source wakes with stale context and works the same subject in parallel. A relaunch must retire its source, and only the newest copy of a subject may be relaunched.
- Keywords: relaunch, rescue, cdx handoff, auto-continue, usage limit, duplicate session, superseded, child registry, tmux pane
- Use when: changing crow-relaunch, crow rescue, the child registry or the hub relaunch flow.
- Skip when: changing mission resumes (item_488).

# Problem
- Two children on one work project start on account A. A hits its 5h limit and both are relaunched on account B, where the owner keeps answering their questions.
- B then hits its weekly limit. At A's 5h reset, Claude Code auto-continues both originals with their pre-relaunch context: they redo fixes, re-ask decided questions and push.
- The hub then relaunches the B copies again without checking the live originals: four sessions run on two subjects. A hub Escape in one pane also denies a push the owner had approved. Specifics: local/notes/2026-12-21-duplicate-sessions.md.

# Scope
- In:
  - S1 Retire the source: after a successful relaunch, crow-relaunch cancels the source pane's auto-continue (Escape on its tmux pane when it shows the limit banner) and ends it, or marks it so cdx will not resume it. The child registry records `superseded_by: <new conversation>` on the source.
  - S2 Newest copy only: `crow runs relaunch <id>` and `crow rescue` refuse a conversation that has a `superseded_by`, and refuse when another live pane holds the same child (same child id or same task and workspace). The refusal names the live or newest copy.
  - S3 Child keeps its id: the relaunched pane takes over the child id (h-...) in the registry, so Desk shows one row per subject and supervisor nudges go to the live copy.
  - S4 Hub check: runbooks/hub-relaunch (or the relaunch section it lives in) says to list live panes for the project (`crow children`, tmux) before any relaunch.
  - S5 Hub hands off pane keys: the hub never sends keys into a repo session pane that shows a prompt (AskUserQuestion, permission ask). `crow` refuses a send-keys to a pane in prompt state and points to the owner. A hub Escape once denied a force-push the owner had approved.
  - S6 Dead panes leave Desk: a child whose pid is gone shows `done` within one feed refresh, never `working`.
- Out:
  - Merging two diverged conversations.

# Acceptance criteria
- AC1: relaunching a limit-cut pane leaves no auto-continue on the source; test with a fake pane or a dry-run check of the planned Escape/exit.
- AC2: a second relaunch of a superseded conversation is refused with the newest copy's id (test).
- AC3: after a relaunch, `crow children` shows one live row for the child, on the new account (test).
- AC4: the runbook step is written (done 2026-12-21, runbooks/interrupted-sessions.md step 0).
- AC5: a hub send-keys to a pane in prompt state is refused (test).
- AC6: a child with a dead pid is `done` on the next work-feed build (test).

# Progress
- 2026-12-23: built on branch `item-489-retire-source`, not merged yet. The item closes once that branch is on main.

# Evidence
- AC1: `tests/test_crow_relaunch.py` `test_retire_plan` (Escape only with the banner and no open prompt), `test_retire_presses_escape_then_ends_the_session`, `test_dry_run_names_the_source_it_would_end`, `test_a_handoff_that_never_comes_up_leaves_the_source`. The Escape is checked with a stub, the exit with a real process. No real Claude session was relaunched.
- AC2: `test_a_relaunch_ends_the_source_and_the_child_keeps_its_id` (second relaunch refused with the new id, no cdx handoff call), `test_rescue_leaves_a_superseded_conversation_alone`; in `tests/test_crow_children.py`, `test_the_refusal_names_the_end_of_the_relaunch_chain`, `test_a_relaunch_is_refused_while_another_pane_holds_the_subject`, `test_a_relaunch_is_refused_for_the_same_task_in_the_same_tree`.
- AC3: the same end-to-end test reads the registry listing behind `crow children`: one live row, same `h-` id, new account and conversation. Also `test_a_child_never_goes_back_to_a_retired_launch`.
- AC4: runbooks/interrupted-sessions.md step 0, plus the new section "After a relaunch: one live copy".
- AC5: `tests/test_crow_focus.py` `test_agent_keys_are_refused_on_a_prompt`, `test_the_hub_guard_denies_raw_tmux_keys_to_a_prompt`.
- AC6: `tools/crow-core/internal/api/closed_test.go` `TestDeadPidIsDoneOnTheNextBuild` (failed and lagging dispatch scan), `TestPidAlive`; the registry side in `test_a_session_follows_its_cdx_launch_record`.
- Runs on 2026-12-23: full Python suite 2167 passed, 3 skipped; `go test ./...` in tools/crow-core all ok; ruff clean. Nest tests not run: no Nest file changed.

# Decisions
- The source is retired only after the new session is seen running.
- A source that is working or shows a prompt is ended too, without the Escape.
- A new session that gives no conversation id within 30s (Codex) is recorded without one.
- A session with no child entry is recorded only under `superseded`; no child row is created for it.
- "Agent" means the caller carries `CLAUDECODE` or `CDX_AGENT_PID`. Keys from Nest and the owner's terminal pass.
- `crow-prompt answer` keeps its own owner guard. Raw `kitten @` keys are not guarded.
- The stuck `working` rows were not reproduced. A failed or slow dispatch scan is the likely cause, and the feed now checks each pid itself.
