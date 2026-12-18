## item_482_crow_doctor_checks_claude_api_connectivity - crow doctor checks Claude API connectivity per account
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 75%
> Confidence: 70%
> Progress: 0%
> Complexity: Low
> Theme: tooling
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: crow doctor does not check whether each account reaches the Claude API. claude doctor has an API connectivity section since 2.1.331.
- Keywords: claude doctor, crow doctor, connectivity, accounts, health, category robustness-security
- Use when: extending crow doctor or credential checks.
- Skip when: token expiry (item_386).

# Problem
- An account that cannot reach the API is found only when a run fails on it.
- Claude Code 2.1.331 adds an API connectivity section to `claude doctor`.

# Scope
- In:
  - S1 Check that `claude doctor` runs headless and gives a parsable connectivity result under a cdx profile home.
  - S2 `crow doctor --credentials` adds one line per account from it. A failure joins the credential watch alerts.
- Out:
  - Network fixes.

# Acceptance criteria
- AC1: `crow doctor --credentials` shows API connectivity per Claude account.
- AC2: An unreachable account raises one credential watch alert.

# AC Traceability
- AC1 -> S2. Proof: doctor test with a stubbed result.
- AC2 -> S2. Proof: alert file test.
- request-AC4 -> this item. Proof: AC1 to AC2.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_089_adopt_tool_updates_nov_dec_2026`
- Primary task(s): (none yet)

# Priority
- Priority: Low
- Category: robustness-security
- Size: S
- Rationale: A cheap check on top of the existing credential watch.

# Notes
- Source: vault CR-0W/Tool updates/2026-11-30 (Claude Code 2.1.331).
- Draft until S1 shows the command fits a headless call.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
