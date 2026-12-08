## item_317_idle_read_only_watch_on_open_threads_and_sprint - Idle read-only watch on open threads and sprint
> From version: 1.0.0
> Schema version: 1.0
> Status: Obsolete
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: When no run is active, a small read-only run reads open threads, the sprint and stale MRs, and leaves FYI inbox items ("I looked at X, here is Y"). It never sends, pushes or edits.
- Keywords: idle, watch, proactive, read-only, inbox, threads, sprint, timer
- Use when: building background work that runs between sessions.
- Skip when: runs the owner starts.

# Problem
- Crow does nothing between sessions. Dots researches its user's goals while idle over read-only connections.

# Scope
- In:
  - `bin/crow-idlewatch` on a systemd user timer, built like crow-toolwatch: a no-model pre-filter (no active run, quota under the warn mark, something changed since last time) then one small-model run with `--permission review`.
  - Inputs: Open Threads, sprint tickets, MRs waiting, due items. Output: at most three FYI inbox items per pass, each with a source link.
  - Allowed account from the dispatch policy; skip when the 5h quota is past 85%.
- Out:
  - Any write outside the inbox: no Jira, mail, Teams, forge or vault edit.

# Acceptance criteria
- AC1: The timer skips when a run is active, nothing changed, or quota is high; tests cover each skip.
- AC2: A pass leaves at most three FYI items with sources; the run is read-only (review permission).
- AC3: Runbook written and indexed.

# AC Traceability
- req_074 AC3 -> this slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_074_dots_inspired_crow_reaches_the_owner_and_works_while_idle
- Primary task(s): (none yet)
- Depends on: item_151_autonomy_dial_per_kind_and_mission_under_the_hard_rules
- Superseded by: `logics/backlog/item_367_push_watchers_for_runs_mrs_quota_and_threads.md`

# Priority
- Priority: Low
- Rationale: Spends quota; build after the owner can reach and steer crow from the phone.

# Notes
- Inspired by Dots idle proactive research (read-only connections).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
