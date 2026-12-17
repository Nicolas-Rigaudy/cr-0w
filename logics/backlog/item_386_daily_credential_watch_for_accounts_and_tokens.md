## item_386_daily_credential_watch_for_accounts_and_tokens - Daily credential watch for accounts and tokens
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85
> Confidence: 80
> Progress: 100%
> Complexity: Medium
> Theme: automation
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Expired cdx account auth or forge tokens are found only when a run fails on them.
- Keywords: credential, token, expiry, auth, accounts, watch
- Use when: building crow automation (research: vault CR-0W/Research/Automation research - Jarvis vs crow.md)
- Skip when: work outside crow automation

# Problem
- Expired cdx account auth or forge tokens are found only when a run fails on them.

# Scope
- In:
  - daily read-only pass built on crow doctor --json: cdx account auth, gh and glab tokens, keyring service tokens
  - push when something is broken or expires within 7 days
  - writes a receipt (item_384)
- Out:
  - refreshing credentials automatically
  - secrets in any output

# Acceptance criteria
- AC1: a broken account or a token expiring within 7 days produces one push naming the service and the fix command
- AC2: no secret value appears in output, receipts or push

# AC Traceability
- AC1 -> `bin/crow_credentials.py` findings (cdx logins, gh/glab auth, keyring tokens from local/tokens.yaml) -> `bin/crow-credwatch run` writes local/state/alerts/credentials.json -> core `pushAlerts` sends each new ref once (kind `alert`, title `<service>: <problem>, run <fix>`). Proof: `tests/test_crow_credentials.py`, `push_alerts_test.go::TestPushAlertsOncePerRef` (once per ref, none after restart, resent when it comes back).
- AC2 -> values are never read: keyring via `crow_lib.secret_items()` (names only), gh/glab judged by exit code, glab PAT by `expires_at` only. Proof: `test_forge_tokens_never_leak_the_secret` (fake token in stdout and stderr never reaches a finding).

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_012_daily_automation_in_nest`
- Architecture decision(s): (none yet)
- Request: `req_079_daily_automation_prepared_rituals_nest_buttons_push_watchers_evening_card`
- Primary task(s): `task_038_orchestrate_daily_automation_in_nest`

# Priority
- Priority: Medium
- Rationale: Gaps against Jarvis's automation (nexus #3), owner decisions 2026-12-08.

# Notes
Picks (made without the owner, per the hand-off):
- Delivery: core only pushed inbox asks, prompts and missions, and ntfy is not configured. Added a generic watcher alert file (`<state>/alerts/<watcher>.json`) and push kind `alert`, mutable in Nest. item_367 push watchers can reuse it.
- `crow-doctor --credentials` is opt-in: it calls gh and glab, so the default doctor run and its tests stay offline.
- A source that does not answer (cdx status down) fails the check and leaves the last alert file untouched, so refs are not forgotten and resent. gh/glab are re-checked once before a "not logged in" alert.
- The glab login is an OAuth keyring token with no expiry date; only a PAT expiry is watched.
- Timer: `crow-credwatch install-timer` (crow-routine, daily 09:00, retry 60m, receipt per run).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
