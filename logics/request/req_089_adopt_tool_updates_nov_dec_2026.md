## req_089_adopt_tool_updates_nov_dec_2026 - Adopt tool updates Nov-Dec 2026
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 90%
> Confidence: 85%
> Complexity: Medium
> Theme: tooling
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.

# AI Context
- Summary: Turn the tool updates reported from 2026-11-09 to 2026-12-18 (cdx-manager, Claude Code, rtk, logics-manager) into adoption work that makes crow cheaper in tokens, more powerful, or more robust and secure. It also fixes the weekly toolwatch, which fails since 2026-12-14.
- Keywords: tool updates, toolwatch, cdx-manager, Claude Code, rtk, logics-manager, adoption, budget_unverifiable
- Use when: picking up an adoption from the Tool updates reports, or checking whether a reported feature is already planned.
- Skip when: upgrading a tool binary only.

# Needs
- Every adoption proposal in the Tool updates reports either lands as a backlog item, a note on an open item, or a recorded drop.
- The weekly toolwatch reports again, and an out-of-quota account no longer fails it silently.

# Context
- Sources: vault `CR-0W/Tool updates/` reports 2026-11-09, 2026-11-16, 2026-11-23, 2026-11-30, 2026-12-07 and "2026-12-18 cdx".
- Installed on 2026-12-18: cdx-manager 0.31.5, Claude Code 2.1.352, rtk 1.4.0, logics-manager 2.24.9.
- Toolwatch failed on 2026-12-14 with cdx `budget_unverifiable`. The cause is a weekly usage limit on the default account that cdx reports as an unpriceable budget. Details in item_474.
- Each candidate was checked against bin/, tools/, share/, runbooks/ and .claude/. Adopted ones are dropped below.
- Category tags: tokens, power, robustness-security. Few updates save tokens directly. item_476 and the item_375 note come closest.

# Acceptance criteria
- AC1: Toolwatch and retro survive an out-of-quota account and alert on failure (item_474).
- AC2: Run state and Desk detail read the new cdx conversation fields: background tasks, progress, turn time, mode, PR links, channel interrupt (item_475, item_476, item_477).
- AC3: Run guards match current Claude Code rule parsing, isolated runs get read-only inputs, and skill inline shell is guarded (item_478, item_479, item_481).
- AC4: Account picks and doctor use the new cdx and Claude Code checks (item_480, item_482).
- AC5: Review patterns and runbooks carry the remaining reported changes (item_483, item_484).

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Companion docs
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- `bin/crow-toolwatch`
- `bin/crow-retro`
- `bin/crow-runs`
- `bin/crow-focus`
- `bin/crow_lib.py`
- `local/tools.yaml`

# Backlog
- `item_474_toolwatch_and_retro_survive_an_out_of_quota_account`
- `item_475_stall_checks_and_desk_read_cdx_background_tasks`
- `item_476_desk_shows_run_progress_turn_time_mode_and_pr_links`
- `item_477_pause_sessions_through_cdx_send_interrupt`
- `item_478_retest_run_deny_lists_against_claude_rule_changes`
- `item_479_isolated_runs_read_inputs_through_ro_input`
- `item_480_account_picks_pass_floors_to_cdx_select`
- `item_481_guard_skill_inline_shell_with_preskillshellcommand`
- `item_482_crow_doctor_checks_claude_api_connectivity`
- `item_483_review_md_from_the_review_ledgers`
- `item_484_runbook_notes_for_mcp_tokens_and_oversized_prompts`

# Notes
- Execution order: item_474 first (the watch is blind). Then item_478, item_475, item_477, item_476. Draft items wait for their first scope check.
- Open items annotated instead of new items:
  - item_375 (cut crow-core polling): cdx 0.31.0 serve and call, cached conversation reads.
  - item_450 (automatic handoff): cdx 0.30.0 restart with wait and status.
  - item_160 (isolated workspace-write missions): read-only inputs, isolated toolchains, the 2026-12-09 toolchain failure.
  - item_182 (retro mission kind): cause of the budget_unverifiable failures.
  - req_048 (rtk failures): rtk 1.0 to 1.4 changes, re-measure on 1.4.0.
  - item_232 (private skills per account): MCP-served skills in Claude Code 2.1.332.
- Dropped:
  - Already adopted: run signals, stall reason, fresh status and quota_fresh, vision, send --from, --on-busy, send --file, the hub handoff (item_339), --pid targeting, rtk recall.
  - Version upgrades: Claude Code, rtk and logics-manager are current.
  - Fable 5.2 rates: declined by the owner.
  - .cdx-context.json for crow-ctx: not used on purpose (bin/crow-accounts).
  - Stats by day: crow-usage reads transcripts with its own cache and cdx prices.
  - rtk gain parsing: crow-usage already uses `rtk gain --daily --format json`.
  - cdx MCP server: crow-core MCP plus serve and call cover it.
  - logics-manager withdraw and retire: already used through lifecycle-ops. Worktree root fix and sibling MCP need no change.
  - Upstream fixes with no crow change: compaction, resume, subagent model, ExitWorktree, the allowedTools regression, butler restart, auth login, .mcp.json, heartbeat, PLAYWRIGHT, GPU, send validation, SSH silence, secret names, folder-trust imports, faster tail, the 0.29.7 login probe.
  - Out of scope: remote-control settings, response compression env.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
