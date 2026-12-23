## item_474_toolwatch_and_retro_survive_an_out_of_quota_account - Toolwatch and retro routines survive an out-of-quota account
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 85%
> Complexity: Low
> Theme: tooling
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The weekly toolwatch and the retro batch pick the default account with no quota check. An empty account fails them with a misleading cdx error, and nothing retries or alerts.
- Keywords: toolwatch, retro, budget_unverifiable, quota, account pick, routine, retry, alert, category robustness-security
- Use when: changing how crow-toolwatch or crow-retro pick an account, retry or report a failure.
- Skip when: the retro mission kind itself (item_182).

# Problem
- 2026-12-14 09:57: `crow-toolwatch run` failed with cdx `budget_unverifiable` ("Measured usage cannot be priced; USD budget enforcement is unavailable"). The retro batch failed 3 times the same morning with the same code.
- Root cause (run 0a81c8a7, stdout log): both used `crow-accounts default` (the main account). It had 0% weekly quota left. Claude answered "You've hit your weekly limit" (429 `usage_limit_reached`) with zero tokens. cdx saw no model (`cost_reason: model_not_observed`) and reported `budget_unverifiable` instead of the limit.
- The routine logged one failure and stopped. No alert reached Nest. The vault report of 2026-12-18 found it by hand.
- Releases never reported since: cdx 0.29.6 to 0.31.5, Claude Code 2.1.338 to 2.1.352, rtk 1.4.0, logics-manager 2.24.8 to 2.24.9. The next timer run is 2026-12-21.

# Scope
- In:
  - S1 `crow-toolwatch` and `crow-retro` pick their account with `crow-accounts pick` (scope hub, floors) instead of `crow-accounts default`. `CROW_ACCOUNT` still wins.
  - S2 A run that ends with `budget_unverifiable` and zero usage, or with a usage-limit result, reads as "account out of quota". It retries once on the next ranked account, else exits 75 so `crow-routine` retries later.
  - S3 A failed toolwatch or retro run writes a watcher alert (`<state>/alerts/<watcher>.json`, item_386) naming the account and the real cause.
  - S4 One manual `crow-toolwatch run` after the fix reports the missed releases.
  - S5 File the masked error in cdx-manager's own Logics. cdx should report the provider's usage limit.
- Out:
  - Dropping the USD budget on these runs.
  - The retro mission kind (item_182).
  - Changing account floors in local/accounts.yaml.

# Acceptance criteria
- AC1: With the default account at 0% week, `crow-toolwatch run` runs on another ranked account or exits 75. It never fails with `budget_unverifiable`.
- AC2: The same holds for the `crow-retro` batch.
- AC3: A failed run shows as an alert in Nest the same day, with the account and the cause.
- AC4: A vault Tool updates note covers cdx 0.29.6 and later, and `last_read` in local/tools.yaml is bumped.
- AC5: cdx-manager has a request for the masked error.

# AC Traceability
- AC1 -> S1, S2. Proof: test with a stubbed run result (zero usage, usage-limit text).
- AC2 -> S1, S2. Proof: the same test on crow-retro.
- AC3 -> S3. Proof: alert file test and a live check.
- AC4 -> S4. Proof: the note and the tools.yaml diff.
- AC5 -> S5. Proof: its ref in Notes.
- request-AC1 -> this item. Proof: AC1 to AC5.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_089_adopt_tool_updates_nov_dec_2026`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Category: robustness-security
- Size: S
- Rationale: The update watch is blind since 2026-12-14. The retro batch shares the same failure.

# Notes
- Source: vault CR-0W/Tool updates/2026-12-18 cdx ("To fix first"); toolwatch log 2026-12-14; cdx 0.31.5, Claude Code 2.1.352.
- Related: item_182 (retro mission kind) lists the same error. Its cause is recorded there.
- The same pattern hit a dispatch on 2026-12-09.
- 2026-12-23, branch `item-474-routine-quota` (not on main yet):
  - `bin/crow_oneshot.py` holds the account pick, the usage-limit check, the single move to the next account and the alert. `crow-toolwatch` and `crow-retro` (batch and by-hand) use it. `CROW_ACCOUNT` forces an account and never moves. `CROW_SESSION_ACCOUNT` no longer counts: it is inherited and not checked for quota.
  - AC1: `tests/test_crow_routine_out_of_quota.py` runs the real script and the real pick against a fake cdx. Default at 0% week: runs on the second account. Masked 429: moves once. All out: exit 75.
  - AC2: three batch tests in `tests/test_crow_retro.py` with the same masked result.
  - AC3: alert file tests cover the account and the cause, and the clear on success. crow-core already pushes these files (item_386, unchanged). No live failure was provoked: it would have notified the owner's phone. The live check stays open.
  - AC4: met before this branch by the run of 2026-12-22 15:07. Note `Tool updates 2026-12-22` covers cdx 0.29.6..0.31.5; `last_read` is cdx 0.31.5, claude 2.1.355, rtk 1.4.0, logics-manager 2.24.9. Not run again.
  - AC5: open. The registry marks cdx-manager as an external project since 2026-12-08: needs go to upstream issues after the owner OKs the text. Nothing was written in its repo. Draft ready: vault CR-0W/Drafts/cdx-budget-masks-usage-limit-issue.md.
  - After landing: run `bin/crow-toolwatch install-timer` once from the main checkout. The installed routine has no retry; the new one retries after 2h, 6h and 24h.
  - Tests: full Python suite 2160 passed, 3 skipped. No Go or Nest file changed.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
