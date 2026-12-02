## item_342_account_picks_trust_only_fresh_quota - Account picks trust only fresh quota
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Low
> Theme: cdx
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-02 11:25:54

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
