## item_386_daily_credential_watch_for_accounts_and_tokens - Daily credential watch for accounts and tokens
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85
> Confidence: 80
> Progress: 0%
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
- AC1 -> This backlog slice. Proof: AC1: a broken account or a token expiring within 7 days produces one push naming the service and the fix command
- AC2 -> This backlog slice. Proof: AC2: no secret value appears in output, receipts or push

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

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
