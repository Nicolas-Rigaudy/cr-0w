## item_394_shorter_agent_sessions_to_cut_tokens_per_reply - Shorter agent sessions to cut tokens per reply
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85
> Confidence: 70
> Progress: 0%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Lower the average context read per reply (84k on 2026-12-08) by keeping agent sessions shorter. 93% of Opus spend happens at 50-150k context; session start size is already small.
- Keywords: tokens, context per turn, long sessions, compaction, wrap, split, owner-prefs
- Use when: changing session length habits, compaction caps, wrap/split prompts or what every run reads at start.
- Skip when: per-run model or budget choices (done in item_213).

# Problem
- Each reply rereads the whole session. Sessions that run long (hub and repo, interactive and runs) cost most: 93% of Opus spend is at 50-150k context, average 84k per reply over 7 days.

# Scope
- In:
  - Find which sessions spend most at 50-150k (`bin/crow-cost-audit`, `crow usage`) and why they ran long.
  - Earlier split prompts: lower the wrap/split nudge threshold (`bin/crow-ctx`, today 120k) if the data supports it.
  - The owner-prefs slice per task (about 5% on a long run, left open from item_213 AC4).
- Out:
  - Model or effort changes per run kind (item_213).

# Acceptance criteria
- AC1: The top long sessions of one week are listed with their cause (one line each) in the notes.
- AC2: One or two changes chosen with the owner from AC1 are built and tested.
- AC3: Average context per reply (`crow-cost-audit --days 7`, `k per turn`) is lower than 84k two weeks after the change, read from the Friday rollups.

# AC Traceability
- AC1 -> (pending)
- AC2 -> (pending)
- AC3 -> (pending)

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_008_crow_cost_and_reliability_pass_batched_retros_script_gathers_session_names_account_choice`
- Primary task(s): (none yet)
- Follows: item_213 (token optimization pass two)

# Priority
- Priority: Medium
- Rationale: Recurring cost; the owner chose per-reply tracking on 2026-12-08.

# Notes
- 2026-12-08 baseline: 7 days 907.6M context read, $524, 10790 turns, 84k per turn; run start median 31k, hub start median 44k.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

