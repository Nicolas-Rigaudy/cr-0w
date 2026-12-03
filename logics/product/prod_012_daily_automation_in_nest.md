## prod_012_daily_automation_in_nest - Daily automation in Nest
> Date: 2026-12-03
> Status: Proposed
> Related request: `req_079_daily_automation_prepared_rituals_nest_buttons_push_watchers_evening_card`
> Related backlog: `item_364_prepared_rituals_on_timers_with_saved_output`, `item_365_brief_as_the_first_nest_card_of_the_day`, `item_366_nest_quick_buttons_for_routines_ready_items_and_rescue`, `item_367_push_watchers_for_runs_mrs_quota_and_threads`, `item_368_evening_eod_card_in_nest`
> Related task: `task_038_orchestrate_daily_automation_in_nest`
> Related architecture: (none yet)
> Reminder: Update status, linked refs, scope, decisions, success signals, and open questions when you edit this doc.

# Overview
Rituals prepared on timers, one-tap actions and phone alerts, so the day runs from Nest without typing commands.

# Goals
- Brief back in daily use through Nest
- No ritual needs a typed command
- Failures and blockers reach the phone at once

# Non-goals
- Auto-posting to Confluence, Teams or mail
- Work push or merge without the owner
- A second scheduler beside systemd user timers

# Scope and guardrails
- In: scaffolded request, product, backlog, orchestration task, validation, and handoff context.
- Out: unrelated workflow docs and implementation of generated tasks.

# Key product decisions
- Use structured input as the source of truth for generated docs.
- Keep generated write paths local and repo-bounded.

# Success signals
- Generated docs pass lint and audit without broad manual rewrites.
- Context-pack output can be handed to an implementation agent directly.

# References
- Product back-reference: `req_079_daily_automation_prepared_rituals_nest_buttons_push_watchers_evening_card`
- Task back-reference: `task_038_orchestrate_daily_automation_in_nest`
