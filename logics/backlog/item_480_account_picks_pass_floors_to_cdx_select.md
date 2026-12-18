## item_480_account_picks_pass_floors_to_cdx_select - Account picks pass their floors to cdx select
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
- Summary: crow re-implements the cdx select order and checks floors itself. cdx select now takes floors and exclusions and gives a reason per rejected profile.
- Keywords: cdx select, min-available, avoid-provider, exclude, account pick, floors, crow-accounts, category robustness-security
- Use when: changing account picking.
- Skip when: scope overrides (item_473).

# Problem
- `crow_lib` mirrors the `cdx select` order and applies scope floors from local/accounts.yaml itself.
- The 2026-12-18 report notes a pick that landed on a near-empty shared account overnight.
- cdx 0.28.0 and 0.30.0 make `select` the single selection, with `--min-available`, `--exclude`, `--avoid-provider` and a reason per rejected profile. crow uses none of these flags.

# Scope
- In:
  - S1 Compare crow's pick with `select --min-available <floor> --exclude <ask-first and never accounts>` for each scope over a week of picks.
  - S2 If they agree, `crow-accounts pick` delegates the quota part to cdx and keeps crow policy (scope ranks, ask-first, never) on top.
  - S3 Refusals quote the cdx reason per account.
- Out:
  - Changing floors or ranks.

# Acceptance criteria
- AC1: A week of picks matches between crow and cdx, or the differences are listed.
- AC2: A refusal names each rejected account with the cdx reason.

# AC Traceability
- AC1 -> S1. Proof: table in Notes.
- AC2 -> S3. Proof: crow-accounts test.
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
- Rationale: One source for quota decisions and less crow code.

# Notes
- Source: vault CR-0W/Tool updates/2026-12-07 (cdx 0.28.0) and 2026-12-18 cdx (0.30.0), adoption row 6.
- Draft: S1 decides whether S2 is worth it.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
