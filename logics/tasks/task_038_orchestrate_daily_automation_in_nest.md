## task_038_orchestrate_daily_automation_in_nest - Orchestrate daily automation in Nest
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 35%
> Complexity: Medium
> Theme: Implementation delivery
> Reminder: Update status/understanding/confidence/progress and linked request/backlog references when you edit this doc.
> Indicators reviewed: 2026-12-08 13:29:14

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: orchestrate, daily, automation, nest
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Context
- Orchestrate the scaffolded request chain and keep sibling implementation slices linked.

# Plan
- [x] 1. item_234 first (scheduling base), with item_384 receipts (2026-12-08)
- [ ] 2. Prepared rituals, then the brief card
- [ ] 3. Push watchers on item_178 and item_317; credential watch item_386
- [ ] 4. Quick buttons
- [ ] 5. Evening card with req_078
- [x] 6. Fold in Jarvis's answer on nexus #3 (2026-12-08: items 384-387, research note in vault Research/)
- [ ] 7. Personal repos with CI move to agent PRs with auto-merge (item_387, Draft until the owner OKs the repo split)
- [ ] ADR 009 checkpoint: update affected Logics docs during each meaningful wave and leave the repo commit-ready.
- [ ] Keep commit creation under operator control; do not force one commit per micro-step.
- [ ] GATE: do not close until lint, audit, and scaffold validation pass.

# Backlog
- `item_364_prepared_rituals_on_timers_with_saved_output`
- `item_365_brief_as_the_first_nest_card_of_the_day`
- `item_366_nest_quick_buttons_for_routines_ready_items_and_rescue`
- `item_367_push_watchers_for_runs_mrs_quota_and_threads`
- `item_368_evening_eod_card_in_nest`
- `item_384_run_receipts_and_silence_alerts`
- `item_386_daily_credential_watch_for_accounts_and_tokens`
- `item_387_personal_repos_with_ci_agent_prs_merge_on_green`

# Definition of Done (DoD)
- [ ] Generated request, product, backlog, and task docs are present.
- [ ] Context-pack handoff is available when requested.
- [ ] Validation passes.
- [ ] Meaningful waves followed ADR 009: affected docs updated and the repo left commit-ready without automatic commits.

# AC Traceability
- request-AC1 -> `item_364_prepared_rituals_on_timers_with_saved_output`. Proof deferred to slice closeout.
- request-AC7 -> `item_364_prepared_rituals_on_timers_with_saved_output`. Proof deferred to slice closeout.
- request-AC2 -> `item_365_brief_as_the_first_nest_card_of_the_day`. Proof deferred to slice closeout.
- request-AC3 -> `item_365_brief_as_the_first_nest_card_of_the_day`. Proof deferred to slice closeout.
- request-AC4 -> `item_366_nest_quick_buttons_for_routines_ready_items_and_rescue`. Proof deferred to slice closeout.
- request-AC7 -> `item_366_nest_quick_buttons_for_routines_ready_items_and_rescue`. Proof deferred to slice closeout.
- request-AC5 -> `item_367_push_watchers_for_runs_mrs_quota_and_threads`. Proof deferred to slice closeout.
- request-AC6 -> `item_368_evening_eod_card_in_nest`. Proof deferred to slice closeout.

# Validation
- 2026-12-08 step 1: `pytest tests/test_crow_routine.py` 12 passed; live paused-timer check on systemd (receipt-probe).

# Report
- 2026-12-08 step 1 done: `crow-routine add|rm|list|exec|lock|receipt|check|since` (also `crow schedule`, `crow lock`), receipts in `local/state/receipts.jsonl`, dispatched runs write `run:<project>/<label>` receipts. Runbook `runbooks/scheduled-routines.md`. WSL backend untested on a real WSL machine.

# Links
- Request: `req_079_daily_automation_prepared_rituals_nest_buttons_push_watchers_evening_card`
- Product brief(s): `prod_012_daily_automation_in_nest`
- Architecture decision(s): (none yet)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Audit 2026-12-08
- Progress set to 35%. Built: step 1: items 364, 365 (56aa95f brief card, d704f4d), 384 receipts, afbd0e6 rituals; bin/crow-routine receipts. Left: 366-368, 386, 387 unbuilt
- 2026-12-16 roadmap driver (road_003 R1): stays open as the daily automation umbrella; items 178, 366-368, 386, 387 remain.
