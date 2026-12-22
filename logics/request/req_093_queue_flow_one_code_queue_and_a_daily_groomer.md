## req_093_queue_flow_one_code_queue_and_a_daily_groomer - Queue flow: one code queue and a daily groomer
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 95%
> Confidence: 85%
> Complexity: High
> Theme: workflow
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.

# AI Context
- Summary: Build variant B of the queue flow, approved 2026-12-21: one queue in crow-core, limits per account, a land stage, one report and a daily groomer per project. It replaces the driver session.
- Keywords: queue, matcher, belts, valve, gate, land stage, groomer, intake, report, autopilot
- Use when: building or ordering any part of the queue flow.
- Skip when: work kinds (req_090) or Nest screens (req_091).

# Needs
- Work starts, lands and reports without a driver session.
- Each project roadmap stays true without the owner asking for a cleanup.

# Context
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`, section "Migration order (variant B)". Decision: vault `CR-0W/Decisions/2026-12-21 Queue flow variant B approved.md`.
- Step 2 is `req_090_work_kinds_rework`, except the instructions cleanup and tool trims, which are here.
- Partly built: owner gate, dependencies and order (`item_498`), landing of finished personal branches (`item_275`, `item_509`), one landing ask (`item_499`).
- Older items that feed a step: `item_233`, `item_297`, `item_371`, `item_443`, `item_496`.
- Nest screens of the flow come from the design sessions of `req_091`.
- Autopilot is off for cr-0w. Filing these items starts nothing.

# Acceptance criteria
- AC1: One queue file holds all queued work and the three old files are gone.
- AC2: A personal item goes from Ready to main with no driver session.
- AC3: A work item stops at an MR draft in the Inbox.
- AC4: A project that moved is groomed once that day; one that did not costs no tokens.
- AC5: One day without a driver costs less per landed item than the baseline.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Companion docs
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- `tools/crow-core/internal/autopilot/autopilot.go`
- `bin/crow-ready`
- `bin/crow_children.py`
- `runbooks/hub-events.md`

# Backlog
Execution order. The child event fix and the two follow-up missions wait on nothing and can go at any time.
- `item_521_roadmap_order_drives_the_ready_list`: step 1. Roadmap order drives the Ready list.
- `item_522_cost_baseline_per_item_and_dollars_per_quota_point`: step 1. Cost baseline per item and dollars per quota point.
- `item_523_instructions_cleanup_short_preamble_and_tool_trims`: step 2. Instructions cleanup, short run preamble and tool trims.
- `item_524_gate_kind_and_source_fields_on_items`: step 3. Gate, kind and source fields on items.
- `item_525_one_queue_file_with_manual_and_auto_entries`: step 4. One queue file with manual and auto entries.
- `item_526_account_slots_owner_reserve_and_day_share`: step 5. Account slots, owner reserve and day share.
- `item_527_matcher_shares_slots_across_projects`: step 5. Matcher shares slots across projects.
- `item_528_reset_sweep_near_the_weekly_reset`: step 5. Reset sweep near the weekly reset.
- `item_529_land_stage_reviews_repairs_and_prepares_work_mrs`: step 6. Land stage: review, one fix round, work MR drafts.
- `item_530_child_events_fire_only_on_a_real_state_change`: step 7. Child events fire only on a real state change.
- `item_531_failure_classes_progress_watch_and_repair_once`: step 7. Failure classes, progress watch and repair once.
- `item_532_queue_log_and_one_report`: step 8. Queue log and one report.
- `item_533_open_the_cr_0w_valve_and_retire_the_driver`: step 9. Open the cr-0w valve and retire the driver.
- `item_534_daily_project_roadmap_groomer`: step 10. Daily project roadmap groomer.
- `item_535_intake_sources_file_items_on_the_roadmap`: step 10. Intake sources file items on the roadmap.
- `item_536_release_flow_per_closed_milestone`: step 10. Release flow per closed milestone.
- `item_537_tools_spike_qmd_serena_and_graphify`: follow-up mission. Tools spike: qmd, Serena and graphify on three questions.
- `item_538_vault_audit_cleanup_list_and_findability_plan`: follow-up mission. Vault audit: cleanup list and findability plan.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
