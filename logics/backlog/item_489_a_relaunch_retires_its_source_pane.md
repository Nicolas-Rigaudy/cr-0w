## item_489_a_relaunch_retires_its_source_pane - A relaunch retires its source pane
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 75%
> Progress: 0%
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
