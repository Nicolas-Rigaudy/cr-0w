## req_074_dots_inspired_crow_reaches_the_owner_and_works_while_idle - Dots-inspired: crow reaches the owner and works while idle
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 90%
> Confidence: 85%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.
> Indicators reviewed: 2026-12-01 14:33:48

# AI Context
- Summary: Four features taken from OpenAI Dots: reply from the phone notification, approval rules the owner edits, an idle read-only watch, and runs that report progress and show live.
- Keywords: dots, push, notification, reply, autonomy, rules, idle, watch, progress, live, run view
- Use when: planning how crow reaches the owner away from the laptop or works between sessions.
- Skip when: review flow (req_071) or Nest themes.

# Needs
- Crow only speaks when asked. Dots messages its user with progress, questions and decisions, takes replies from the notification, and researches read-only while idle.
- The owner picked four ideas, then five more from the deeper reviews, on 01/12 from the research note `CR-0W/Research/openai-dots/Dots inspiration 2026-12-01.md`.

# Context
- Existing work this builds on: phone push item_178 (Ready), autonomy dial item_151 (Ready), inbox item_134 (Done), Nest answer sheet item_168 (90%), take control item_103 (Draft), crow-toolwatch item_141, deny-by-default background runs.
- Hard rules stay above every feature: work push, MR, merge, mail and Teams always ask.

# Acceptance criteria
- AC1: A waiting decision reaches the phone and can be answered from the notification.
- AC2: The owner edits which actions need approval from Nest; hard rules cannot be loosened.
- AC3: An idle read-only watch leaves inbox items about open threads and the sprint, and never sends, pushes or edits.
- AC4: A running run posts short progress items and its terminal is visible live in Nest.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Companion docs
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- Vault: CR-0W/Research/openai-dots/Dots inspiration 2026-12-01.md
- [TechCrunch: OpenAI launches Dots](https://techcrunch.com/2026/09/29/openai-launches-dots-its-bubbly-agentic-avatar/)

# Backlog
- item_178_phone_push_when_something_needs_the_owner (first)
- item_316_reply_from_the_phone_notification (after 178)
- item_151_autonomy_dial_per_kind_and_mission_under_the_hard_rules (parallel; Nest rules editor added 01/12)
- item_318_runs_post_progress_to_the_inbox_and_show_live_in_nest (after 178)
- item_317_idle_read_only_watch_on_open_threads_and_sprint (needs 151 for its rules)
- item_322_independent_send_checker_before_each_outward_action (parallel, no dependency)
- item_321_crow_drafts_autonomy_rules_from_repeated_approvals (after 151)
- item_319_events_wake_a_read_only_triage_run (after 317)
- item_320_follow_up_watch_list_for_things_the_owner_asks_crow_to_keep_an_eye_on (after 317)
- item_323_nest_schedule_view_of_timers_and_rituals (after 234)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
