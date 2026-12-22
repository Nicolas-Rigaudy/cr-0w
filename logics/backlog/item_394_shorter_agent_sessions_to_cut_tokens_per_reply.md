## item_394_shorter_agent_sessions_to_cut_tokens_per_reply - Shorter agent sessions to cut tokens per reply
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95
> Confidence: 85
> Progress: 35%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 15:18:12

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
- AC1 -> Notes "2026-12-15 top sessions"; `bin/crow-cost-audit --top N` (branch item-394-session-length)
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
- 2026-12-22 cause found: the summary fires about 33k under the window (150k gives a median of 118k), and the account variable overrides the repo setting of 200000. Modelled best window: 200k to 250k at today's growth, about 200k once outputs are capped. Research: vault `CR-0W/Research/usage-system-pass.md`. Applying 200k waits on the owner.
- 2026-12-22: last step of `req_092_usage_system_pass_sessions_fill_and_reload_too_fast`. Once items 504 and 505 are live, compare the 150k window with a larger one on the same work: tokens written, tokens re-read, calls per summary. Raising it cuts reloads and makes each call re-read more. This replaces the open pick a, b or c. Summaries fire at about 118k although the setting says 150k: find out why first.
- 2026-12-08 baseline: 7 days 907.6M context read, $524, 10790 turns, 84k per turn; run start median 31k, hub start median 44k.
- 2026-12-15 re-read (7 days): $450, 10191 turns, 78k per turn. Opus 50-100k 63% and 100-150k 22% of spend; 0 turns past 150k.
- 2026-12-15 top sessions (AC1), from `crow-cost-audit --days 7 --top 20` plus compaction counts. Every top session peaks at 115-119k: the auto-compact window, never a wrap.
  - godot rk1 "ok what's next" (43f8ee54): $45, 813 turns, avg 87k. One session for days, 37 auto-compacts, each restart at a median 62k.
  - Nest motion design system build (4f3bb422): $43, 974 turns, avg 86k. 20 compacts, 35 cdx handoff prompts kept in the same session.
  - nexus card and Ultron answers (902f2425): $35, 728 turns, avg 85k. 19 compacts, topic changes inside one session.
  - "next work on crow" hub (45c89c62): $19, 459 turns, avg 87k. 8 compacts, 18 handoff prompts, several topics.
  - Background run (9a743202): $14, 272 turns, avg 74k. 7 compacts: one run built more than one scope.
  - Worktree session item_419 build (3081a1df): $12, 250 turns. 6 compacts, 14 handoff prompts.
  - "next work on cr-0W, agents and supervisor" (96c6c597): $12, 300 turns. 5 compacts, chained topics.
  - lambda prod workflows audit (bd8e2291): $9, 147 turns, avg 91k. 5 compacts, large file reads.
  - Background run (20e3af93): $7.5, 191 turns. 3 compacts.
  - lambda sprint "what's next" (81c36d18): $7, 141 turns, avg 89k. 4 compacts, chained tickets.
- Cause, all rows: sessions continue through auto-compaction instead of ending. A compacted session restarts at about 62k (summary plus reread files) against 32-44k for a fresh one, then climbs to about 116k, so every cycle runs in the 60-116k band. The cdx handoff prompt near 120k is often answered and the session continues.
- Candidate changes for AC2 (owner pick, not built): (a) lower `CLAUDE_CODE_AUTO_COMPACT_WINDOW` (crow-ctx cap) to about 100k; (b) after the 2nd compaction, crow-ctx tells the session to /wrap and /clear, the restart then reads 40k not 62k; (c) background runs stop after one compaction and report, the remaining scope goes to a new run.
- 2026-12-15 skipped in this run: AC2 (needs the owner's pick, signal sent), AC3 (measured two weeks after AC2), owner-prefs slice (left for the AC2 pass).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T20:01:34.273116+00:00 | cdx | 5984f21df4fc4482ab15b74478136ad3 | autopilot-item_394_shorter_agent_sessions_to_cut_tokens_per_reply | succeeded |  |  |

# R1 landing 2026-12-16
- Merged to main by d44f0052. Left: AC2 owner pick among the candidate changes.
- 2026-12-16 roadmap driver (road_003 R1): stays open: waits for the owner's pick and a two-week re-check.
