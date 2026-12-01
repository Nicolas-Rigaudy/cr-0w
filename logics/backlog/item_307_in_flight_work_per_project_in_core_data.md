## item_307_in_flight_work_per_project_in_core_data - In-flight work per project in core data
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90
> Confidence: 85
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Core data lists, per registered project, the work started and not finished: Jira tickets in progress, branches with uncommitted or unpushed changes, and the last ended session on each branch.
- Keywords: in flight, unfinished, branch, dirty, unpushed, jira in progress, resume, projects section
- Use when: building the data behind the Project page In flight section.
- Skip when: the page UI (item_222), the Desk Ready list rows (item_247).

# Delivered (2026-12-01)
- `bin/crow_inflight.py`, called by `bin/crow-registry`: each project gets `in_flight` rows, and the output gets `in_flight_note`. The core passes them through `/api/state/projects`, so no Go change was needed and there is no Go test.
- A row is a checkout (the repo or a `<repo>.wt/*` worktree) with changes, unpushed commits (past the default branch when it has no upstream), an open MR of the owner (mrs cache), or a ticket in progress. Each in-progress sprint ticket with no checkout gets a row too. Fields: checkout, branch, ticket, summary, jira_status, changed, ahead, last_commit_at, mr, session, active_at.
- Untracked symlinks (tooling a worktree setup links in) do not count as changes.
- The ticket key comes from the branch (`ticket_pattern` in local/jira.yaml, default `[A-Z][A-Z0-9]+-\d+`). Jira data comes from the item_247 cache.
- The last session is the newest transcript in that checkout's folder across cdx profiles: conversation id, account, branch, last event. The live `cdx can-resume` check was left out (too slow for a 300 s section).
- AC1: the req_073 branch was committed since and now has MR !251. It shows as one row with ticket, Jira status, MR link and the 2026-12-01 session. AC2 and AC3 are covered by tests. AC4 is pytest only (tests/test_crow_inflight.py).

# Problem
- A Jira ticket was started on 2026-11-25 in a work repo (its feature branch, 11 modified files, no commit, no MR). Its session ended. Nest shows nothing about it (req_073).
- `bin/crow-registry` gives `dirty` and `ahead` counts only: no branch, no ticket, no session.

# Scope
- In:
  - `bin/crow-registry` git block gains `branch`, `ticket` (first `[A-Z][A-Z0-9]+-\d+` in the branch name), `changed` (files), `ahead`, `last_commit_at`, and the same for each worktree under `<repo>.wt/`. Main or master with nothing pending is not in flight.
  - Jira: reuse item_247's fetch script and cache; tickets of the owner with status category In Progress are joined to a project by branch ticket key, else by the repo hint.
  - Last session: the most recent ended Claude session whose cwd is that checkout (session cache the Desk resume list already reads), with its conversation id and account, when cdx can resume it.
  - Core exposes the result as `in_flight` per project in the projects section (or `/api/state/work` filtered by project), one row per branch or ticket: project, branch, ticket key, summary, Jira status, changed, ahead, MR link if one exists, last session, age.
  - Generic code only (engine side); ticket regex and Jira site come from config.
- Out:
  - Writing to Jira or git. Page UI.

# Acceptance criteria
- AC1: With today's state the work repo entry from the req_073 case has one row: its feature branch, its ticket key, its Jira status, changed 11, the 2026-11-25 session as resumable.
- AC2: A clean main checkout gives no row; a pushed branch with an open MR gives a row with the MR link.
- AC3: Jira down or no token: git and session rows stay, ticket fields empty, a section note says why.
- AC4: pytest for the registry parse and the join; Go test for the core field.

# AC Traceability
- req_073 AC1 -> this item. Proof: AC1, AC2.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Dependencies
- item_247 Jira fetch script and cache (build that part first).

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_073_nest_shows_what_needs_doing_per_project_unfinished_work_included
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Unfinished work is invisible in Nest today; the owner lost track of a started ticket.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
