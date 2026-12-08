## road_002_crow_roadmap_from_the_open_threads_order - Crow roadmap from the open threads order
> Date: 2026-12-01
> Status: Active
> Related product: `prod_005_crow_jarvis_layer`
> Related request: `req_075_nest_projects_page_portfolio_roadmap_and_start`, `req_071_nest_mrs_review_flow_and_visible_session_starts`, `req_069_nest_butler_chat_polish_and_failure_clarity`, `req_068_a_full_work_day_from_nest_without_a_terminal`, `req_070_desk_and_ops_handle_missions_runs_and_queues`, `req_067_afk_queue_runs_itself`, `req_074_dots_inspired_crow_reaches_the_owner_and_works_while_idle`, `req_072_nest_gundam_theme_with_system_light_and_dark`, `req_057_nest_on_the_laptop_replaces_the_owner_s_terminals`, `req_055_a_work_day_from_nest_without_a_terminal`, `req_054_nest_sees_and_pilots_everything_deck_does`, `req_028_jarvis_layer_missions_inbox_butler_chat_model_router`, `req_062_nest_hero_holotable_redesign_detailed_planets_and_a_new_board`, `req_060_nest_deck_track_all_work`, `req_059_nest_hero_planets_from_projects`, `req_056_crow_on_the_windows_tower`, `req_053_nest_home_design_pass_netrunner_palette_holographic_hero_and_jarvis_chrome`, `req_045_periodic_tool_update_watch`, `req_040_nest_deck_two_themes_3d_world`, `req_026_personal_butler`, `req_024_background_mail_drafts`, `req_022_crow_deck_as_the_work_hub_terminal_cockpit_and_phone_control`, `req_021_load_plugins_and_mcp_per_session_kind`, `req_020_terminal_design_system_and_design_review_workflow`, `req_014_crow_management_checks_and_actionable_deck`, `req_011_crow_deck_rework_terminal_true_mockups`, `req_008_crow_cost_and_reliability_pass_batched_retros_script_gathers_session_names_account_choice`, `req_006_clean_crow_releases_versioning_test_pipeline_install_and_update_path`, `req_000_crow_watch_and_bar_modules_ui_ux_pass_session_titles_savings_stats`, `req_063_nest_pages_and_inbox_as_the_home_for_everything_that_waits`, `req_064_paul_s_feedback_and_a_modular_public_crow`, `req_065_nest_butler_is_the_cr_0w_hub_and_queued_missions_start_on_their_own`, `req_077_sessions_ask_the_owner_through_the_nest_inbox`, `req_080_manage_the_work_queue_from_the_nest_projects_board`, `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`, `req_073_nest_shows_what_needs_doing_per_project_unfinished_work_included`, `req_078_daily_learnings_review_approve_what_crow_learns_then_plan_and_launch_it`, `req_079_daily_automation_prepared_rituals_nest_buttons_push_watchers_evening_card`
> Reminder: Update status, milestone scope, linked refs, risks, and success signals when you edit this doc.
> Indicators reviewed: 2026-12-08 15:11:50

# AI Context
- Summary: Order for crow after the Nest pass: projects and roadmap, finish in-flight, butler polish, Desk/Ops, supervising hub, AFK runner, Dots features, then the Later lane. Replaces road_001.
- Keywords: roadmap, milestones, now next later, nest, projects, butler, dots
- Use when: Picking the next crow item or placing a new request.
- Skip when: You need execution details for a single backlog item or task.

# Summary
Agreed with the owner on 2026-12-01 (item_325). Milestones are ordered by goal and grouped Now / Next / Later. Within a milestone, items run in the listed order. Each item is built in a fresh session from its backlog doc. A new request is placed here when it is groomed.

# Milestones
## 1 - Projects and roadmap (Now)
- Goal: every project shows health, milestone and its next ready items from one source.
- Scope: `req_075_nest_projects_page_portfolio_roadmap_and_start`: `item_325_rebuild_the_cr_0w_roadmap_from_the_open_threads_order` + `item_324_roadmap_docs_are_kept_current_by_crow_while_it_works` → `item_326_portfolio_data_for_every_project_in_one_script_and_core_section` → `item_330_start_a_session_from_any_ready_row_in_one_click` → `item_329_projects_overview_page_build`, `req_077_sessions_ask_the_owner_through_the_nest_inbox` (`item_349_nest_choice_cards_notes_multi_pick_recommended_and_other` done, `item_348_crow_ask_any_session_posts_a_question_to_the_inbox_and_gets_the_answer_back` AC2 retest, `item_352_sessions_and_skills_send_rich_asks_through_crow_ask` built, real runs pending, `item_350_design_boards_in_an_ask_side_by_side_flip_and_zoom_in_nest` done, `item_351_docs_and_reports_in_an_ask_read_and_comment_in_nest` done, `item_358_inbox_answers_session_prompts_in_place` done, `item_356_images_in_desk_chat_as_thumbnails_with_zoom` done) → `req_080_manage_the_work_queue_from_the_nest_projects_board`: `item_369_projects_board_lists_every_launchable_logics_item_with_viewer_filters` → `item_370_logics_item_detail_in_nest_with_reader_chain_graph_and_status_actions` → `item_371_queue_a_logics_item_or_add_it_to_the_afk_batch_from_nest` → `item_222_nest_project_page_and_planet_click_routing` → `item_327_work_projects_take_their_roadmap_from_jira_and_the_team_roadmap_doc` → `item_331_desk_keeps_done_and_failed_apart` (after the MR session).
  - `req_083_nest_answers_every_action_at_once`: Nest answers every action at once
  - `req_079_daily_automation_prepared_rituals_nest_buttons_push_watchers_evening_card`: Daily automation: prepared rituals, Nest buttons, push watchers, evening card
  - `req_084_confluence_local_index`: Local searchable Confluence index kept up to date
- Exit signal: the Nest Projects page reads the core `portfolio` section and ready order equals roadmap order.
- Progress: 14/24 closed

## 2 - Finish in-flight work (Now)
- Goal: nothing left In progress.
- Scope: `item_332_nest_chat_and_asks_update_as_fast_as_the_terminal` (AC2/AC3), `req_071_nest_mrs_review_flow_and_visible_session_starts` `item_298_session_start_fails_loudly_and_opens_on_desk` + `item_286_nest_mrs_follow_ups_review_through_crow_review_run_key_hints_rerun_ci`, `item_279_nest_stop_on_a_mission_run_stops_the_mission`, `req_072_nest_gundam_theme_with_system_light_and_dark` `item_310_nest_modern_and_cyber_themes_on_the_design_system`, `item_213_token_optimization_pass_two_cheaper_dispatched_runs_and_hub`, `item_219_design_sessions_survive_compaction`, `item_029_trim_hub_start_context_and_fix_per_model_usage`, `item_246_desk_rework_for_day_to_day_use_with_the_butler_rail`, `item_249_nest_feels_smooth_on_every_screen`, `req_057_nest_on_the_laptop_replaces_the_owner_s_terminals` `item_190_laptop_missions_from_the_approved_missions_board`.
- Exit signal: `logics-manager status` lists none of these In progress.
- Progress: 1/14 closed

## 3 - Butler polish (Next)
- Goal: the butler chat answers clearly and fails visibly.
- Scope: `req_069_nest_butler_chat_polish_and_failure_clarity` `item_290_failed_mission_says_why_in_work_feed_and_butler` → `item_278_desk_hides_the_butler_from_its_session_list` → `item_287_butler_chat_renders_replies_like_the_session_chat` + `item_289_butler_says_sir_sparingly` → `item_292_mission_rows_and_ops_badge_open_the_mission`; `req_068_a_full_work_day_from_nest_without_a_terminal` `item_277_nest_drafts_survive_a_remount`, `item_280_core_missions_pick_an_account_by_dispatch_policy`, `item_281_nest_chat_acts_like_a_terminal_session`.
- Exit signal: `req_069_nest_butler_chat_polish_and_failure_clarity` and `req_068_a_full_work_day_from_nest_without_a_terminal` Done.
- Progress: 3/10 closed

## 4 - Desk and Ops (Next)
- Goal: missions, runs and queues are handled from Desk and Ops.
- Scope: `req_070_desk_and_ops_handle_missions_runs_and_queues` `item_293_desk_and_ops_sketch_options_from_real_nest_data` → `item_297_core_data_for_ops_capacity_and_the_afk_batch` → `item_296_nest_ops_capacity_lanes_and_afk_batch_tab` / `item_295_nest_desk_rebuild_on_deck_panes`; `item_285_module_switches_on_the_nest_settings_page_through_crow_modules` module switches, `item_294_core_snooze_route_for_threads_and_checks_agenda_snooze_button` snooze route, `item_302_shared_page_shell_and_deck_components_for_every_nest_page` shared page shell, `item_340_desk_chat_input_pinned_bottom`.
- Exit signal: `req_070_desk_and_ops_handle_missions_runs_and_queues` Done; Settings toggles modules.
- Progress: 1/9 closed

## 5 - Supervising hub (Next)
- Goal: crow agents talk through cdx channels and the hub supervises its child sessions.
- Scope: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`: `item_333_agent_messages_never_stand_in_for_owner_approval`, `item_334_send_to_sessions_through_the_cdx_channel`, `item_335_agent_state_from_cdx_agents` (done) → `item_336_run_signals_and_stalls_in_the_inbox` → `item_337_hub_session_as_the_supervisor_that_receives_events` → `item_338_hub_and_repo_sessions_talk_both_ways` → `item_344_hub_picks_inline_work_a_supervised_repo_session_or_a_background_run` → `item_345_hub_unblocks_its_child_sessions_and_relays_only_owner_decisions` → `item_346_several_hub_chats_and_butler_share_one_supervisor`; `item_339_hub_restarts_itself_through_cdx_automatic_handoff`, `item_342_account_picks_trust_only_fresh_quota`, `item_347_nest_shows_which_agent_asked_for_a_permission_prompt`.
- Exit signal: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub` Done.
- Progress: 3/13 closed

## 6 - AFK runner (Next)
- Goal: the AFK queue runs itself.
- Scope: `req_067_afk_queue_runs_itself` `item_233_afk_quota_scheduler_report_languages_and_summary_schema` → `item_275_core_lands_finished_afk_branches` → `item_276_nest_afk_queue_runner_view`; mission items `item_099_core_publishes_and_holds_every_forge_credential`, `item_101_personal_auto_merge_gate_for_mission_branches`–103, `item_110_stop_guard_for_runs_that_end_without_a_valid_version_file`–113 and `item_112_skill_and_reply_contract_for_each_mission_kind` follow.
- Exit signal: a queued AFK job starts, runs and reports without the owner.
- Progress: 0/8 closed

## 7 - Dots features (Next)
- Goal: crow reaches the owner and works while idle.
- Scope: `req_074_dots_inspired_crow_reaches_the_owner_and_works_while_idle` `item_178_phone_push_when_something_needs_the_owner` push → `item_316_reply_from_the_phone_notification` reply, `item_151_autonomy_dial_per_kind_and_mission_under_the_hard_rules` dial → `item_321_crow_drafts_autonomy_rules_from_repeated_approvals`, `item_322_independent_send_checker_before_each_outward_action`, `item_318_runs_post_progress_to_the_inbox_and_show_live_in_nest`, `item_317_idle_read_only_watch_on_open_threads_and_sprint` → `item_319_events_wake_a_read_only_triage_run`, `item_320_follow_up_watch_list_for_things_the_owner_asks_crow_to_keep_an_eye_on`, `item_323_nest_schedule_view_of_timers_and_rituals` (after `item_234_routine_scheduling_with_lock_and_retry`).
- Exit signal: `req_074_dots_inspired_crow_reaches_the_owner_and_works_while_idle` Done.
- Progress: 1/12 closed

## 8 - Later
- Goal: parked until milestones 1–7 close or the owner pulls one forward.
- Scope:
  - Work day and Jarvis: `req_055_a_work_day_from_nest_without_a_terminal`, `req_054_nest_sees_and_pilots_everything_deck_does`, `req_028_jarvis_layer_missions_inbox_butler_chat_model_router`, `req_065_nest_butler_is_the_cr_0w_hub_and_queued_missions_start_on_their_own`, `req_064_paul_s_feedback_and_a_modular_public_crow` (Paul / modular).
  - Nest pages, hero, laptop: `req_063_nest_pages_and_inbox_as_the_home_for_everything_that_waits`, `req_040_nest_deck_two_themes_3d_world`, `req_057_nest_on_the_laptop_replaces_the_owner_s_terminals`, `req_062_nest_hero_holotable_redesign_detailed_planets_and_a_new_board`, `req_053_nest_home_design_pass_netrunner_palette_holographic_hero_and_jarvis_chrome`, `req_059_nest_hero_planets_from_projects`, `req_060_nest_deck_track_all_work`, `item_209_nest_session_terminal_mode_replaces_log_chat_folds_tool_details`, `item_248_laptop_home_left_column_readable_and_filling_its_height`.
  - Management assistant: `req_014_crow_management_checks_and_actionable_deck`, `item_122_crow_home_is_the_private_config_repo_itself`, `item_123_checks_engine_reads_sprint_dates_from_jira`, `item_124_render_the_checks_action_options_on_deck_home`.
  - Design kit and modules: `req_020_terminal_design_system_and_design_review_workflow`, `req_000_crow_watch_and_bar_modules_ui_ux_pass_session_titles_savings_stats`, `req_011_crow_deck_rework_terminal_true_mockups`, `req_022_crow_deck_as_the_work_hub_terminal_cockpit_and_phone_control`.
  - Mail and personal butler: `req_024_background_mail_drafts`, `req_026_personal_butler`.
  - Tower: `req_056_crow_on_the_windows_tower`. Tool watch: `req_045_periodic_tool_update_watch`. Plugins per session: `req_021_load_plugins_and_mcp_per_session_kind`.
  - Release path: `req_006_clean_crow_releases_versioning_test_pipeline_install_and_update_path` (AUR, Homebrew, docs).
  - `req_078_daily_learnings_review_approve_what_crow_learns_then_plan_and_launch_it`: Daily learnings review: approve what crow learns, then plan and launch it
  - `req_073_nest_shows_what_needs_doing_per_project_unfinished_work_included`: Nest shows what needs doing per project, unfinished work included
  - `req_081_lower_crow_background_cpu`: Lower crow background CPU on the laptop
  - `req_082_inbox_visual_pick_ux_refactor`: Inbox visual picks: zoom, compare and pick in one place
  - `req_001_crow_account_switching_and_session_resume`: crow account switching and session resume
- Exit signal: each request is pulled into a numbered milestone before it starts.
- Progress: 1/33 closed
