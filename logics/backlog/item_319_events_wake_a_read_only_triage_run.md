## item_319_events_wake_a_read_only_triage_run - Events wake a read-only triage run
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
- Summary: Forge, Jira and mail events (new review comment, failed pipeline, mail from a named person, ticket change) start a small read-only triage run that leaves one inbox item.
- Keywords: events, triggers, webhook, poll, triage, read-only, inbox
- Use when: adding event-driven background work.
- Skip when: timer-based rituals (item_234).

# Problem
- Crow only notices events at the next brief. Dots wakes on an incoming email or new data.

# Scope
- In:
  - Event sources polled cheaply by core (crow-activity, crow-mrs, Jira) with a seen-set; a whitelist of event kinds in local/policy.yaml.
  - One read-only run per event batch (`--permission review`), debounced, quota-aware (skip past 85%).
  - Output: one inbox item per event with the source link and a suggested next move.
- Out:
  - Acting on the event (replies, pushes, ticket edits).

# Acceptance criteria
- AC1: An event of a whitelisted kind leaves one inbox item within the poll interval; repeats are not reported twice.
- AC2: Unlisted event kinds and high quota start nothing; tests cover both.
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
- - Depends on: item_317_idle_read_only_watch_on_open_threads_and_sprint (shares the run kind)
- Superseded by: `logics/backlog/item_385_supervisor_sweep_every_30_minutes_in_work_hours.md`

# Priority
- Priority: Medium
- Rationale: Reviews rank second; a new review comment should reach the owner fast.

# Notes
- Inspired by Dots email and new-data triggers.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
