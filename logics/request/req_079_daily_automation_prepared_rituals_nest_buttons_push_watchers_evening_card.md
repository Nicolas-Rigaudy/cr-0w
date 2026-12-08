## req_079_daily_automation_prepared_rituals_nest_buttons_push_watchers_evening_card - Daily automation: prepared rituals, Nest buttons, push watchers, evening card
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 90%
> Confidence: 85%
> Complexity: High
> Theme: automation
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.
> Indicators reviewed: 2026-12-08 13:06:15

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: daily, automation, prepared, rituals, nest, buttons, push, watchers, evening, card
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Needs
- Since moving to Nest the owner no longer runs /brief: rituals must be ready when Nest opens, not typed in a terminal.
- One tap in Nest starts a routine or a Ready Logics item.
- The phone is told at once when something fails, stops or needs the owner.
- The day ends with an eod card in Nest instead of a typed /eod.

# Context
- Today only crow-retro, crow-toolwatch and crow-dealwatch run on systemd user timers; brief, daily, weekly, mgmt-weekly and eod are typed by hand.
- item_234 (routine scheduling with lock and retry), item_178 (phone push) and item_317 (idle read-only watch) are Ready at 0% and are the base of this request.
- Nest Reports already has a brief slot; brief, daily and eod save no output yet.
- crow-routine run|pause|resume drives timers and can back the buttons.
- Hard rules stay: posting to Confluence, Teams, mail, work push and merge need the owner's OK. Prepared rituals stop at a draft.
- Jarvis answered on nexus #3 (2026-12-08). Gaps folded in: run receipts with silence alerts (item_384), a supervisor sweep (item_385), a credential watch (item_386), agent PRs with auto-merge on personal repos with CI (item_387). Research: vault CR-0W/Research/Automation research - Jarvis vs crow.md.
- Owner decisions 2026-12-08: personal repos may auto-merge on green CI; sweep every 30 minutes in work hours.
- Owner decisions 2026-12-03: plan all four groups (prepared rituals, quick buttons, push watchers, evening card).

# Acceptance criteria
- AC1: Brief, daily, weekly and mgmt-weekly run on timers (weekdays brief before the owner starts, daily before 11:30, weekly Friday 9:00, mgmt-weekly Monday 8:00; times in local config) and save their output where Nest reads it.
- AC2: The first Nest open of the day shows the brief card first, with the top 3 and links into reviews, runs and threads.
- AC3: Prepared drafts (daily, weekly, mgmt-weekly) open in Nest for edit and approve; posting still needs the owner's OK.
- AC4: Nest buttons start brief, retro, eod and daily now, launch a Ready Logics item through crow dispatch (whitelist, max 2), and rescue limit-cut sessions.
- AC5: Phone push fires for a failed or limit-stopped run, a run waiting on the owner, a new comment or red pipeline on the owner's MR, quota at 85% on the active account, and due or stale threads in the morning.
- AC6: An evening card in Nest asks the eod questions and files the answers in the vault; the learnings review (req_078) sits next to it.
- AC7: Every routine and watcher shows last run, next run and result in Nest, and can be paused.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Companion docs
- Product brief(s): `prod_012_daily_automation_in_nest`
- Architecture decision(s): (none yet)

# References
- logics/backlog/item_234_routine_scheduling_with_lock_and_retry.md
- logics/backlog/item_178_phone_push_when_something_needs_the_owner.md
- logics/backlog/item_317_idle_read_only_watch_on_open_threads_and_sprint.md
- logics/request/req_078_daily_learnings_review_approve_what_crow_learns_then_plan_and_launch_it.md
- bin/crow-routine
- tools/nest/src/data/reports.ts

# Backlog
- `item_364_prepared_rituals_on_timers_with_saved_output`
- `item_365_brief_as_the_first_nest_card_of_the_day`
- `item_366_nest_quick_buttons_for_routines_ready_items_and_rescue`
- `item_367_push_watchers_for_runs_mrs_quota_and_threads`
- `item_368_evening_eod_card_in_nest`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
