## item_451_open_threads_daily_reconcile - Open Threads stay true: daily reconcile and correct child filing
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 95%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Keep Open Threads true without a hub wrap: a daily reconcile drops lines whose work landed, and supervisor done reports file the child's real branch state in the right section.
- Keywords: open threads, reconcile, supervisor, done report, stale, logics status
- Use when: Building the threads reconcile or touching crow_supervise.done.
- Skip when: Other work.

# Problem
- On 2026-12-15, 13 of about 50 lines were already done (items Done on main, commits pushed, release tagged, work tracked in an MR or Logics). Nobody had removed them.
- Only `wrap` and `eod` in a hub session edit the note. Work finished in repo sessions, background runs or by the supervisor never touches it, so lines go stale the same day.
- `crow_supervise.done` reads the child's checkout at report time: it says "landed on main" when the checkout is on main, even if the commits sit on a pushed MR branch (telematic_events, MR !270), and it names whatever branch is checked out, not the child's (prod audit filed as feature/CD-651-pip-audit-deps).
- It appends the line at the end of the file, which lands it under `## Waiting` instead of `## Crow`, with the whole task text (5-10 lines' worth on one line).

# Scope
- In:
  - `crow-threads reconcile` (or a `crow-pending` verb): for each line, check the refs it names. `item_NNN` Done and its commits on main → drop. Branch named and merged into main → drop. MR `!N` merged → drop. Owner-section lines are only proposed, never dropped.
  - Each drop logs `bin/crow-log "[project] done: ..."` with the reason, as the runbook asks.
  - Runs once a day (morning timer or the supervisor sweep) and in `brief`. Prints what it dropped and what it proposes.
  - `done` filing: use the child's recorded branch or worktree, check `git cherry` against origin main and the forge MR state, write "pushed to MR !N" or "N commits on <branch>" honestly, insert under `## Crow`, and shorten the task to its first sentence.
  - Lines whose Logics item is still open are dropped by the reconcile per the threads-only-outside-Logics rule, after a dry-run report.
- Out:
  - Rewriting the note format or the brief.

# Acceptance criteria
- AC1: With a fixture note holding a Done item line, a merged branch line, an open item line and an owner line, reconcile drops the first two, keeps the others and logs two crow-log lines.
- AC2: A done report from a child whose commits are on an open MR branch files "pushed to MR !N, not merged" under `## Crow`, never "landed on main".
- AC3: The daily trigger runs without a hub session and its result shows in the next brief.
- AC4: runbooks/open-threads.md names the reconcile as a writer.

# AC Traceability
- AC1-AC4 -> This backlog slice. Proof: tests in tests/ and the runbook diff.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (none, raised by the owner on 2026-12-15)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: The owner reads the threads every morning; stale lines hide real asks.

# Notes
- Built on branch item-451-reconcile (b3b205e), not on main: the run guard refuses landing. The hub lands it. Open-item lines are proposed, not dropped (AC1 keeps them).
- Groom of 2026-12-15 (13 removals) logged in the daily note; backup at the session scratchpad.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

