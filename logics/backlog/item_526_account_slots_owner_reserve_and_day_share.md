## item_526_account_slots_owner_reserve_and_day_share - Account slots, owner reserve and day share
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95%
> Confidence: 90%
> Progress: 90%
> Complexity: High
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The limits that decide whether an account can take a run.
- Keywords: slots, reserve, day share, budget, accounts, quota
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- One global cap of 2 runs ignores which account has room and what the owner needs for live work.

# Scope
- In:
  - Run slots per account: 2 on each normal account, 0 on an ask-first account unless named (values in `local/accounts.yaml`). Live sessions 2, soft warning.
  - Owner reserve: 25% of the 5h window on the account carrying live work.
  - Auto work takes 60% of each account's active days. Weekend weights: work 0, personal 0.3, learned from use after two weeks.
  - Caps in dollars by Complexity ($4, $8, $15); admission by quota % with the learned dollars per point.
  - Compare `cdx select` with `crow_lib.py` and draft the cdx pacing issue. Reuse `item_297_core_data_for_ops_capacity_and_the_afk_batch`.
- Out:
  - Choosing which item runs.

# Acceptance criteria
- AC1: Each limit has a test that refuses a start and names the reason.
- AC2: A manual Now launch gets the soft or hard check the note describes.
- AC3: An ask-first account never runs an item that does not name it.

# AC Traceability
- AC1 -> this item. Proof: `tests/test_crow_limits.py` (each rule and its reason) and `tests/test_crow_launch_limits.py` (the same through `crow dispatch`).
- AC2 -> this item. Proof: `tests/test_crow_launch_limits.py`: a manual Now passes a soft limit with a warning and a ledger `override`, and is refused on a hard one, `--force` included.
- AC3 -> this item. Proof: `tests/test_crow_launch_limits.py` and `test_an_ask_first_account_never_runs_a_dispatch_that_does_not_name_it` in `tests/test_crow_quota_failover.py`. The failover of cdx keeps accounts with the `use` policy only (`session_ranking.py`, read, not run).

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_093_queue_flow_one_code_queue_and_a_daily_groomer`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Queue flow step 5 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.
- `item_233_afk_quota_scheduler_report_languages_and_summary_schema` planned a per-account launcher. Take over its launcher part and trim that item.

- Built on branch `mission/night-526`, not on main yet. Left: landing and the live checks (core restart, one manual Now past a limit, one queued auto run).
- Limits live in `bin/crow_limits.py`. Rules: `runbooks/dispatch-background-runs.md`, Account limits. Values: `docs/accounts.example.yaml`.
- Review fixes of 2026-12-23, same branch: a queued launch survives a cdx failure or a held lock, full slots never use the `fallback: auto` account, a restart keeps its budget, a mission started now always passes the soft limits, weekend weight 0 holds on the last days.
- `max_runs: 0` on an ask-first account is the "0 unless named" of the scope: a launch that names it gets the shared default. On a `use` account it means no background run.
- The quota samples of `item_297_core_data_for_ops_capacity_and_the_afk_batch` (`limit-samples.jsonl`) feed the learned weekend weight.
- Comparison with cdx and issue draft: vault `CR-0W/Research/2026-12-23 cdx pacing issue draft.md`. Not posted.

# Dependencies
- `item_522_cost_baseline_per_item_and_dollars_per_quota_point`
- `item_525_one_queue_file_with_manual_and_auto_entries`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-23T08:58:47.579085+00:00 | cdx | eea733aaf84d4e3d9c822cb4c49190ae | night-526-fix | succeeded |  |  |
| 2026-12-23T08:37:58.559012+00:00 | cdx | 70a04cec5d414e59920721e00f6a5da1 | night-526 | succeeded |  |  |

