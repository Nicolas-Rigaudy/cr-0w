## road_002_crow_roadmap_from_the_open_threads_order - Crow roadmap from the open threads order
> Date: 2026-12-01
> Status: Superseded
> Related product: `prod_005_crow_jarvis_layer`
> Related request: `req_075_nest_projects_page_portfolio_roadmap_and_start`, `req_071_nest_mrs_review_flow_and_visible_session_starts`, `req_069_nest_butler_chat_polish_and_failure_clarity`, `req_068_a_full_work_day_from_nest_without_a_terminal`, `req_070_desk_and_ops_handle_missions_runs_and_queues`, `req_067_afk_queue_runs_itself`, `req_074_dots_inspired_crow_reaches_the_owner_and_works_while_idle`, `req_072_nest_gundam_theme_with_system_light_and_dark`, `req_057_nest_on_the_laptop_replaces_the_owner_s_terminals`, `req_055_a_work_day_from_nest_without_a_terminal`, `req_054_nest_sees_and_pilots_everything_deck_does`, `req_028_jarvis_layer_missions_inbox_butler_chat_model_router`, `req_062_nest_hero_holotable_redesign_detailed_planets_and_a_new_board`, `req_060_nest_deck_track_all_work`, `req_059_nest_hero_planets_from_projects`, `req_056_crow_on_the_windows_tower`, `req_053_nest_home_design_pass_netrunner_palette_holographic_hero_and_jarvis_chrome`, `req_045_periodic_tool_update_watch`, `req_040_nest_deck_two_themes_3d_world`, `req_026_personal_butler`, `req_024_background_mail_drafts`, `req_022_crow_deck_as_the_work_hub_terminal_cockpit_and_phone_control`, `req_021_load_plugins_and_mcp_per_session_kind`, `req_020_terminal_design_system_and_design_review_workflow`, `req_014_crow_management_checks_and_actionable_deck`, `req_011_crow_deck_rework_terminal_true_mockups`, `req_008_crow_cost_and_reliability_pass_batched_retros_script_gathers_session_names_account_choice`, `req_006_clean_crow_releases_versioning_test_pipeline_install_and_update_path`, `req_000_crow_watch_and_bar_modules_ui_ux_pass_session_titles_savings_stats`, `req_063_nest_pages_and_inbox_as_the_home_for_everything_that_waits`, `req_064_paul_s_feedback_and_a_modular_public_crow`, `req_065_nest_butler_is_the_cr_0w_hub_and_queued_missions_start_on_their_own`, `req_077_sessions_ask_the_owner_through_the_nest_inbox`, `req_080_manage_the_work_queue_from_the_nest_projects_board`, `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`, `req_073_nest_shows_what_needs_doing_per_project_unfinished_work_included`, `req_078_daily_learnings_review_approve_what_crow_learns_then_plan_and_launch_it`, `req_079_daily_automation_prepared_rituals_nest_buttons_push_watchers_evening_card`
> Superseded by: `road_003_cr_0w_roadmap_nest_and_the_agent_system_first` (2026-12-16)
> Reminder: Update status, milestone scope, linked refs, risks, and success signals when you edit this doc.
> Indicators reviewed: 2026-12-22 16:39:04

# AI Context
- Summary: Versioned agent-first order (2026-12-08): 0.9 finish started work, then talk to agents easily, runs you can trust, supervising hub, autonomy, agents that learn, AFK runner, Nest/Desk leftovers, then Later. Replaces road_001.
- Keywords: roadmap, milestones, now next later, agents, asks, runs, supervisor, autonomy, learnings
- Use when: Picking the next crow item or placing a new request.
- Skip when: You need execution details for a single backlog item or task.

# Summary
Agreed with the owner on 2026-12-01 (item_325). Re-ordered on 2026-12-08 after a full audit, with versions. 0.9 finishes everything already started, then the agents come first: talk to them easily (0.10), runs you can trust (0.11), supervising hub (0.12), autonomy (0.13), agents that learn (0.14), AFK runner (0.15), Nest/Desk leftovers (0.16). Design kit, release path and tower are parked in Later. Within a milestone, items run in the listed order; started items are marked with their progress. Each item is built in a fresh session from its backlog doc. A new request is placed here when it is groomed.
Landing rule (from the audit): work is done when it is on main, not when a branch closes the doc. Three builds were lost that way (`inbox-board-pick`, `item-220`, `item-301-review-tab`).

# Milestones
## 0.8 - Unblock the owner (Now, first)
- Goal: agents stop needing the owner behind them: Butler acts on typed orders, R4-VN fixes hub-side blockers, queued work starts, rituals run unattended.
- Why first (owner, 2026-12-11): Butler and R4-VN were unusable without constant taps; a weekly run, two missions and three queued hand-offs stalled the same morning.
- Scope, in order: `item_421_butler_acts_on_the_owner_s_typed_order_without_an_allow_tap` (85%, built on branch `item-421-butler-perms`: delete `go.work`, merge, restart crow-core, live check) → `item_435_supervisor_fixes_hub_side_blockers_and_takes_butler_orders` → `item_438_background_weekly_run_gets_its_vault_writes_and_jira_and_mail_reads` (due 2026-12-17 14:00) → `item_437_launch_queue_keeps_queued_hand_offs_until_they_start` → `item_436_child_reports_go_to_the_supervisor_and_sessions_are_titled_by_task` → `item_431_base_only_runs_share_the_checkout` → `item_280_core_missions_pick_an_account_by_dispatch_policy` → `item_422_dispatch_prompts_carry_owner_prefs` → `item_426_which_kind_when_guide`; then the rest of `req_088_every_agent_knows_the_cr_0w_workflow_in_every_project`: `item_427_shared_agent_contract` → `item_451_open_threads_daily_reconcile` → `item_429_repo_baseline_check_in_doctor` → `item_432_guard_against_raw_cdx_launches` → `item_430_per_project_rule_fixes` → `item_425_agent_role_cards` → `item_434_model_per_role_in_routing` → `item_423_nest_shows_every_plan_question` → `item_424_rule_map_vault_note` → `item_428_shared_reviewer_and_verifier_agents` → `item_433_live_check_both_directions`.
- Then, after the Desk/Ops design picks (`req_087_see_core_decisions_quota_blockers_and_a_fuller_queue`): `item_416_supervisor_card_on_the_nest_desk` → `item_292_mission_rows_and_ops_badge_open_the_mission` → `item_251_dispatch_slots_and_the_409_refusal_from_nest` → `item_383_mr_rows_say_why_they_need_you_and_name_the_failed_job`.
- Paused by this milestone: motion items `item_401`–`item_404` (`item_405_motion_layer_desk` only finishes), tower, design kit, release path, personal mail and budget, `item_207_nest_hero_marketing_reel`.
- Exit signal: a typed order runs with no tap; a blocked run is fixed by R4-VN; the 2026-12-17 weekly reaches the Inbox unattended.
- Progress: 20/31 closed
- `item_449_sessions_started_from_nest_are_registered_as_children`: Sessions started from Nest are registered as children

## 0.9 - Finish what's started (Now)
- Goal: nothing started stays half done; every In progress item lands on main or is re-planned.
- Scope, with why each is not done yet:
  - `item_381_inbox_board_asks_zoom_one_at_a_time_selecting_is_the_pick` (70%) + `item_374_declutter_the_inbox_ask_header_and_answer_bar` (20%): built twice (unmerged branch, then main); a live hub session is reworking it after owner feedback. That session closes both and deletes `inbox-board-pick`. Its follow-up `item_392_board_ask_pick_select_a_card_comment_per_option_approve_and_send` replaces the auto-send with the owner's pick flow.
  - `item_220_nest_lit_table_under_the_frame_budget` (70%, reopened): perf cuts only on branch `item-220`; port onto main and re-measure.
  - `item_238_pending_items_and_follow_ups_as_one_schema` (80%) / `task_026_pending_items_and_follow_ups_as_one_schema_read_by_brief_routines_and_inbox` (90%): only the Inbox "waiting on others" adapter left, shared with `item_223_nest_inbox_home_for_everything_that_waits_on_the_owner` (70%: follow-up source and Decisions-for-owner left).
  - `item_213_token_optimization_pass_two_cheaper_dispatched_runs_and_hub` (65%) + `task_003_deliver_the_crow_cost_and_reliability_pass` (85%): only the before/after measure left; one measuring run closes both.
  - Done 2026-12-08: `item_278_desk_hides_the_butler_from_its_session_list`, `item_142_logics_fleet_in_the_brief`.
  - `item_310_nest_modern_and_cyber_themes_on_the_design_system` (75%): AC3 light modes, Modern light touch-up and Cyber light pass, owner OK.
  - `item_249_nest_feels_smooth_on_every_screen` (40%): AC3 poll-unchanged render test and head idle motion.
- Exit signal: `logics-manager status` lists none of these In progress; `crow doctor` shows no `unlanded` branch.
- Progress: 12/14 closed
- `req_086_nest_supervisor_butler_is_the_voice_a_headless_supervisor_agent_watches_the_work`: Nest supervisor: Butler is the voice, a headless supervisor agent watches the work

## 0.10 - Talk to agents easily (Now)
- Goal: answering an agent takes one glance and one tap, from the laptop or the phone.
- Scope: `item_378_core_pushes_changes_to_nest_instead_of_polling` → `item_332_nest_chat_and_asks_update_as_fast_as_the_terminal` (30%, AC2/AC3 need the push) → `item_352_sessions_and_skills_send_rich_asks_through_crow_ask` (80%, real runs) → `item_347_nest_shows_which_agent_asked_for_a_permission_prompt` (25%) → `item_340_desk_chat_input_pinned_bottom` (verify) → `item_178_phone_push_when_something_needs_the_owner` → `item_316_reply_from_the_phone_notification`; then `item_223_nest_inbox_home_for_everything_that_waits_on_the_owner` remainder → `item_393_ask_viewer_rethink_compare_and_navigate_options_like_an_artifact_viewer` → `item_395_ask_viewer_build_report_and_questions_tabs_free_zoom_popup_arrow_keys` → `item_383_mr_rows_say_why_they_need_you_and_name_the_failed_job`.
- Exit signal: an ask from any session reaches the owner within seconds and the answer returns from Nest or the phone.
- Progress: 7/11 closed

## 0.11 - Runs you can trust (Next)
- Goal: a background run says what it does, never stalls silently and never loses work.
- Scope: `item_388_fix_the_three_failing_suite_tests_module_inventory_and_nest_inbox_fixtures` first → `item_391_unpushed_runs_wait_on_owner` → `item_336_run_signals_and_stalls_in_the_inbox` → `item_318_runs_post_progress_to_the_inbox_and_show_live_in_nest` → `item_148_run_conversation_poller_with_cursors_in_core` (45%) → `item_149_one_line_run_summaries_from_a_cheap_model_cached_per_cursor` → `item_150_deck_agents_panel_shows_the_run_summary_first_and_the_trail_on_a_key`; accounts: `item_342_account_picks_trust_only_fresh_quota` → `item_280_core_missions_pick_an_account_by_dispatch_policy` → `item_251_dispatch_slots_and_the_409_refusal_from_nest` (25%); engine upkeep: `item_390_complexity_ratchet_at_commit_flag_growth_and_duplicate_scripts_against_a_baseline`; cost: `item_394_shorter_agent_sessions_to_cut_tokens_per_reply`. Also `req_027_conversations_feed_for_core_deck_nest` (read any session live from Nest and the deck).
- Exit signal: suite green; every run shows a live one-line summary, stalls land in the Inbox, unpushed work waits with a Push action.
- Progress: 7/13 closed

## 0.12 - Supervising hub (Next)
- Goal: the hub supervises its child sessions and relays only owner decisions.
- Scope: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub` via `task_036_orchestrate_the_crow_multi_agent_channel`: `item_337_hub_session_as_the_supervisor_that_receives_events` → `item_338_hub_and_repo_sessions_talk_both_ways` → `item_345_hub_unblocks_its_child_sessions_and_relays_only_owner_decisions` → `item_344_hub_picks_inline_work_a_supervised_repo_session_or_a_background_run` → `item_339_hub_restarts_itself_through_cdx_automatic_handoff` → `item_346_several_hub_chats_and_butler_share_one_supervisor`; watchers: `item_367_push_watchers_for_runs_mrs_quota_and_threads` → `item_385_supervisor_sweep_every_30_minutes_in_work_hours` → `item_320_follow_up_watch_list_for_things_the_owner_asks_crow_to_keep_an_eye_on`. Also `req_047_make_the_hub_rules_configurable_in_local_policy_yaml` (hub rules in one config file; owner: important). Pulled forward by the owner on 2026-12-09:  via `task_043_orchestrate_the_nest_supervisor_and_butler_split`: `item_411_shared_registry_of_child_sessions_and_runs` (next) → `item_412_supervisor_agent_runs_in_crow_core` → `item_413_events_go_to_the_supervisor_agent` → `item_414_supervisor_unblocks_children_and_relays_only_owner_decisions` → `item_415_butler_is_the_front_desk_for_the_supervisor` → `item_416_supervisor_card_on_the_nest_desk` → `item_417_terminal_hub_is_a_plain_chat`.
- Exit signal: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub` Done.
- Progress: 13/20 closed

## 0.13 - Autonomy (Next)
- Goal: each mission kind has a contract and a dial; safe kinds run on their own under the hard rules.
- Scope: `item_112_skill_and_reply_contract_for_each_mission_kind` (20%) → `item_113_preflight_questions_per_mission_kind_at_dispatch` (20%) → `item_110_stop_guard_for_runs_that_end_without_a_valid_version_file` → `item_160_core_runs_workspace_write_missions_isolated` → `item_151_autonomy_dial_per_kind_and_mission_under_the_hard_rules` (25%) → `item_322_independent_send_checker_before_each_outward_action` → `item_152_turn_on_full_auto_for_the_first_mission_kinds` → `item_321_crow_drafts_autonomy_rules_from_repeated_approvals`. Groundwork: `req_030_spike_mission_safety_and_sandbox` (mission sandbox, guard hook, auto-merge gate) and `req_037_mission_kinds_and_run_contract` (mission kinds, plan then report).
- Exit signal: at least one mission kind runs full auto with the send checker in front of every outward action.
- Progress: 0/10 closed

## 0.14 - Agents that learn (Next)
- Goal: what crow learns is collected daily, approved by the owner, and turned into work.
- Scope: `req_078_daily_learnings_review_approve_what_crow_learns_then_plan_and_launch_it` via `task_037_orchestrate_the_daily_learnings_review`: `item_359_learnings_store_crow_learn_cli_and_daily_vault_note` → `item_360_retro_feeds_the_learnings_store_with_a_deeper_redesign_pass` → `item_361_nexus_and_review_ledger_sources_for_the_learnings_store` → `item_362_daily_review_step_that_approves_dispatches_and_plans` → `item_363_learnings_feed_in_nest_and_deck`; then `item_182_retro_mission_kind_that_improves_crow` (20%).
- Exit signal: `req_078_daily_learnings_review_approve_what_crow_learns_then_plan_and_launch_it` Done.
- Progress: 0/8 closed

## 0.15 - AFK runner (Next)
- Goal: the AFK queue runs itself.
- Scope: `req_067_afk_queue_runs_itself`: `item_297_core_data_for_ops_capacity_and_the_afk_batch` (15%) → `item_233_afk_quota_scheduler_report_languages_and_summary_schema` → `item_275_core_lands_finished_afk_branches` → `item_276_nest_afk_queue_runner_view`. Also `req_023_scheduled_jobs_that_survive_lid_closed_and_offline` (jobs survive a closed lid or no network).
- Exit signal: a queued AFK job starts, runs and reports without the owner.
- Progress: 1/6 closed

## 0.16 - Nest, Desk and Ops leftovers (Later)
- Goal: finish the in-flight Nest work that the agent milestones do not cover.
- Scope: projects board and queue (`req_075_nest_projects_page_portfolio_roadmap_and_start`, `req_080_manage_the_work_queue_from_the_nest_projects_board`), MRs flow (`req_071_nest_mrs_review_flow_and_visible_session_starts`), butler polish (`req_069_nest_butler_chat_polish_and_failure_clarity`, `req_068_a_full_work_day_from_nest_without_a_terminal`), Desk and Ops (`req_070_desk_and_ops_handle_missions_runs_and_queues`), theme (`req_072_nest_gundam_theme_with_system_light_and_dark`), daily automation (`req_079_daily_automation_prepared_rituals_nest_buttons_push_watchers_evening_card`), `req_083_nest_answers_every_action_at_once`, `req_084_confluence_local_index`, `req_073_nest_shows_what_needs_doing_per_project_unfinished_work_included`, `req_057_nest_on_the_laptop_replaces_the_owner_s_terminals`, and the Nest bundle budget (`item_185`). Started here: `task_020_orchestrate_nest_going_live_on_the_core_api` 75%, `task_023_orchestrate_nest_laptop_parity` 70%, `task_019_orchestrate_the_nest_home_design_pass` 65%, `task_038_orchestrate_daily_automation_in_nest` 35%, `item_118`, `item_286`, `item_292`, `item_064`, `item_179`, `item_180`, `item_366`, `item_323`, `item_086`, `item_099`; also `item_302_shared_page_shell_and_deck_components_for_every_nest_page` and `item_294_core_snooze_route_for_threads_and_checks_agenda_snooze_button`.
  - `req_019_release_leverage_cdx_0_25_logics_2_24`: Use what cdx 0.25 and logics-manager 2.24 added
  - `req_085_nest_colour_readability`: Nest colour and readability pass
  - `req_087_see_core_decisions_quota_blockers_and_a_fuller_queue`: See core decisions and quota blockers, and keep the queue full
  - `req_091_nest_screen_redesign_pass_home_desk_projects_ops`: Nest screen redesign pass: Home, Desk, Projects, Ops
  - `req_092_usage_system_pass_sessions_fill_and_reload_too_fast`: Usage system pass sessions fill and reload too fast
  - `req_009_capture_the_owner_s_implicit_work_notes_through_the_day_feed_every_recap`: Capture the owner's implicit work: notes through the day feed every recap
  - `req_093_queue_flow_one_code_queue_and_a_daily_groomer`: Queue flow: one code queue and a daily groomer
  - `req_090_work_kinds_rework`: Work kinds rework: one kind file, research with the web, one Nest row per mission
- Exit signal: these requests Done or pulled into a numbered milestone.
- Progress: 9/34 closed

## Later
- Goal: parked until 0.9–0.16 close or the owner pulls one forward. Design kit, release path and tower parked here by the owner on 2026-12-08.
- Scope:
  - Work day and Jarvis: `req_055_a_work_day_from_nest_without_a_terminal`, `req_054_nest_sees_and_pilots_everything_deck_does`, `req_028_jarvis_layer_missions_inbox_butler_chat_model_router`, `req_065_nest_butler_is_the_cr_0w_hub_and_queued_missions_start_on_their_own`, `req_064_paul_s_feedback_and_a_modular_public_crow` (Paul / modular).
  - Nest pages, hero, laptop: `req_063_nest_pages_and_inbox_as_the_home_for_everything_that_waits`, `req_040_nest_deck_two_themes_3d_world`, `req_057_nest_on_the_laptop_replaces_the_owner_s_terminals`, `req_062_nest_hero_holotable_redesign_detailed_planets_and_a_new_board`, `req_053_nest_home_design_pass_netrunner_palette_holographic_hero_and_jarvis_chrome`, `req_059_nest_hero_planets_from_projects`, `req_060_nest_deck_track_all_work`, `item_209_nest_session_terminal_mode_replaces_log_chat_folds_tool_details`, `item_248_laptop_home_left_column_readable_and_filling_its_height`.
  - Management assistant: `req_014_crow_management_checks_and_actionable_deck`, `item_122_crow_home_is_the_private_config_repo_itself`, `item_123_checks_engine_reads_sprint_dates_from_jira`, `item_124_render_the_checks_action_options_on_deck_home`.
  - Design kit and modules: `req_020_terminal_design_system_and_design_review_workflow`, `req_000_crow_watch_and_bar_modules_ui_ux_pass_session_titles_savings_stats`, `req_011_crow_deck_rework_terminal_true_mockups`, `req_022_crow_deck_as_the_work_hub_terminal_cockpit_and_phone_control`.
  - Mail and personal butler: `req_024_background_mail_drafts`, `req_026_personal_butler`.
  - Tower: `req_056_crow_on_the_windows_tower`, with `item_237_nest_and_crow_core_as_separate_front_and_back_bricks` (90%, only the WSL install test on the tower left). Tool watch: `req_045_periodic_tool_update_watch`. Plugins per session: `req_021_load_plugins_and_mcp_per_session_kind`.
  - Release path: `req_006_clean_crow_releases_versioning_test_pipeline_install_and_update_path` (AUR, Homebrew, docs).
  - `req_073_nest_shows_what_needs_doing_per_project_unfinished_work_included`: Nest shows what needs doing per project, unfinished work included
  - `req_081_lower_crow_background_cpu`: Lower crow background CPU on the laptop
  - `req_001_crow_account_switching_and_session_resume`: crow account switching and session resume
  - Tower and every machine: `req_016_crow_everywhere_multi_machine_and_mobile_control` goes with the tower setup.
  - Fun layer: `req_036_fun_layer_for_crow` (owner: important; research pass first, ask Ultron on nexus about animations).
  - Phone and news: `req_033_spike_android_extras_for_nest`, `req_039_news_board_for_tech_news_and_repos`.
  - Public crow for Paul: `req_050_cover_the_remaining_codex_gaps` (Codex gaps).
  - Cost and memory tools study (with item_394 and rtk): `req_048_find_why_rtk_fails_on_14_of_commands`, `item_088_trial_ponytail_and_codebase_memory_mcp`.
  - Study: `req_051_adopt_ideas_from_life_distributable` (what is useful to adopt).
- Exit signal: each request is pulled into a numbered milestone before it starts.
- Progress: 9/41 closed
