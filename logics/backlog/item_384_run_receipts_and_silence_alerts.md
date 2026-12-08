## item_384_run_receipts_and_silence_alerts - Run receipts and silence alerts
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85
> Confidence: 80
> Progress: 0%
> Complexity: Medium
> Theme: automation
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A routine or run that fails without a trace looks the same as one that did nothing. Jarvis (nexus #3) treats a missing receipt as an alert; crow has no shared record of what ran.
- Keywords: run, receipts, silence, alerts, routine, watcher
- Use when: building crow automation (research: vault CR-0W/Research/Automation research - Jarvis vs crow.md)
- Skip when: work outside crow automation

# Problem
- A routine or run that fails without a trace looks the same as one that did nothing. Jarvis (nexus #3) treats a missing receipt as an alert; crow has no shared record of what ran.

# Scope
- In:
  - one JSONL receipt per run of every routine, watcher and dispatched run, written through crow-routine: job, started, ended, result ok|fail|skipped, summary, next_due
  - a no-model check that flags any job past next_due plus a grace period as stale
  - crow-routine lists the last receipt and stale jobs; Nest and push (item_178) read the receipts
  - land with item_234 (lock and retry): the scheduler writes the receipt
- Out:
  - Nest UI for receipts (item_323)
  - push delivery itself (item_178)

# Acceptance criteria
- AC1: every timer job and dispatched run leaves exactly one receipt with result and summary
- AC2: a job that did not run by next_due plus grace is reported as stale by the check, tested by pausing a timer
- AC3: the brief (item_365) can list everything since a given time from the receipts

# AC Traceability
- AC1 -> This backlog slice. Proof: AC1: every timer job and dispatched run leaves exactly one receipt with result and summary
- AC2 -> This backlog slice. Proof: AC2: a job that did not run by next_due plus grace is reported as stale by the check, tested by pausing a timer
- AC3 -> This backlog slice. Proof: AC3: the brief (item_365) can list everything since a given time from the receipts

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_012_daily_automation_in_nest`
- Architecture decision(s): (none yet)
- Request: `req_079_daily_automation_prepared_rituals_nest_buttons_push_watchers_evening_card`
- Primary task(s): `task_038_orchestrate_daily_automation_in_nest`

# Priority
- Priority: High
- Rationale: Gaps against Jarvis's automation (nexus #3), owner decisions 2026-12-08.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
