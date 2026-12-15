## item_342_account_picks_trust_only_fresh_quota - Account picks trust only fresh quota
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Complexity: Low
> Theme: cdx
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-15 12:06:21

# AI Context
- Summary: CR-0W account picks and quota displays use cdx quota freshness (fresh, stale, auth_locked, unknown) so no run starts on an account believed free from an old reading.
- Keywords: quota, freshness, stale, auth_locked, account, picker, dispatch, cdx status
- Use when: changing account selection or quota display in CR-0W.
- Skip when: cdx's own selection logic.

# Problem
- crow-accounts, crow-usage, crow-afk-preflight and the handoff/dispatch account pick read `cdx status` figures without their freshness. A stale reading can make a spent account look free.
- cdx now reports freshness per session (`fresh`, `stale`, `auth_locked`, `unknown`, see cdx docs/cli.md "Tray snapshot"; `cdx status --fresh` refreshes stale readings). Jarvis adopted it in M-1259.

# Scope
- In:
  - The account pick refreshes or skips accounts whose quota is not fresh; `auth_locked` (a live session holds the account) is reported, not refreshed.
  - crow usage, Nest quota gauges and `crow doctor` show freshness and its reason next to each figure.
  - The `crow: using '<name>'` line says when a pick relied on a refreshed reading.
- Out:
  - Changing cdx's ranking or thresholds.

# Acceptance criteria
- AC1: With a stale reading on the top-ranked account, the pick refreshes it before choosing, or skips it with the reason.
- AC2: Quota figures in crow usage and Nest show fresh, stale, auth_locked or unknown with the reason.
- AC3: No pick or display relies on a figure older than cdx's `quota_freshness_seconds` without saying so.

# AC Traceability
- request-AC2 -> This backlog slice. Proof: a stale top account is refreshed or skipped with its reason.
- AC1 -> `crow_lib.refresh_stale` runs `cdx status --fresh` when an allowed account's reading is stale (auth_locked excluded); `pick_accounts` sets `quota_skip` on a reading still stale or unavailable and `launch_pick` lists it as skipped (`quota stale: <cdx reason>`). Wired in `account_state` (live reads) and `crow-accounts pick`. Proof: `tests/test_crow_quota_freshness.py::test_stale_top_account_is_skipped_with_its_reason`, `::test_stale_top_account_is_refreshed_before_the_pick`, `::test_fresh_and_auth_locked_rows_are_not_refreshed`.
- AC2 -> `crow-usage` limit rows carry `freshness` / `freshness_reason` and the text line ends with `[stale: <reason>]`; Nest Usage shows it on each account row and as a `Quota` fact (`freshnessLabel`); `crow doctor` quota details add `<state>: <reason>`. Proof: `::test_usage_limits_carry_freshness_and_the_line_shows_it`, vitest `usageView.test.ts > freshnessLabel`.
- AC3 -> `quota_freshness` uses cdx `quota_fresh` / `quota_reason`, else the age of `updated_at` against the envelope's `quota_freshness_seconds` (default 600). The `crow: using` and `crow: dispatching on` lines add `quota refreshed before the pick` or `quota auth_locked: <reason>`; a dispatch on a default account whose reading is untrusted says so. `crow-afk-preflight` lists accounts from `cdx status --fresh`. Proof: `::test_auth_locked_stays_pickable_and_the_pick_says_so`, `::test_old_cdx_falls_back_to_reading_age_against_the_limit`.
- Tests: `python3 -m pytest tests`: 1196 passed, 3 skipped, 4 failures outside this change (`test_crow_launch_pick::test_the_hub_passes_the_hub_scope` vision fallback call count, `test_module_inventory` crow-confluence brick, two `test_nest_fixtures` inbox fixtures). Nest: vitest usageView 6 passed, `tsc --noEmit` clean.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_010_crow_multi_agent_channel`
- Architecture decision(s): (none yet)
- Request: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`
- Primary task(s): `task_036_orchestrate_the_crow_multi_agent_channel`

# Priority
- Priority: Medium
- Rationale: independent of the channel items; small and avoids launches on spent accounts.

# Notes
- Added 2026-12-02 from Alex's cdx note on Jarvis M-1259.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-09T12:08:43.229761+00:00 | cdx | 40eb20b5b9d147f6b4f5a6e2997439eb | fresh quota picks (item_342) | succeeded |  | Built on main: refresh or skip stale picks, freshness in crow usage, Nest and doctor |
