## item_364_prepared_rituals_on_timers_with_saved_output - Prepared rituals on timers with saved output
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: automation
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Owner: crow
> Indicators reviewed: 2026-12-08 14:08:48

# AI Context
- Summary: bin/crow-ritual runs brief, daily, weekly and mgmt-weekly headless from crow-routine timers (read-only sandbox kind `ritual`) and saves each output as `Rituals/<date> <name>.md`, served by crow-core reports.
- Keywords: prepared, rituals, timers, saved, output
- Use when: changing ritual times (local/rituals.yaml then `crow-ritual install`), the ritual sandbox, or how Nest reads prepared outputs.
- Skip when: the work is the Nest card itself (item_365) or the scheduler core (item_234).

# Problem
- Rituals only run when typed and save no output Nest can show.

# Scope
- In:
  - build on item_234 (lock and retry)
  - timers for brief, daily, weekly, mgmt-weekly; times in local config
  - headless runs on an allowed account with a read-only whitelist; output saved to the reports store Nest reads
  - last/next run and result per routine
- Out:
  - posting anything
  - Nest UI

# Acceptance criteria
- AC1: each routine runs from its timer and its output appears in the reports store
- AC7: crow-routine lists last run, next run and result

# AC Traceability
- request-AC1 -> This backlog slice. Proof: `crow-ritual install` added timers ritual-brief/daily/weekly/mgmt-weekly; live `crow-routine run ritual-brief` saved `Rituals/2026-12-08 brief.md` (kind, at, run_id, status, denied); crow-core reports serve kind `ritual` with `prepared` (TestBuildReportsRituals); tests/test_crow_ritual.py.
- request-AC7 -> This backlog slice. Proof: `crow-routine list` prints last result, receipt and `next <time>` per routine (rows() next_due, paused shows none).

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
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
