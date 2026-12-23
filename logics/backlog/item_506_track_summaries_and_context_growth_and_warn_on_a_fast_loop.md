## item_506_track_summaries_and_context_growth_and_warn_on_a_fast_loop - Track summaries and context growth and warn on a fast loop
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90
> Confidence: 85
> Progress: 90%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 15:18:11

# AI Context
- Summary: Report summaries, growth per call and reload size per day and model, and warn once when a session loops.
- Keywords: track, summaries, context, growth, warn, fast, loop
- Use when: measuring token use or adding usage alarms
- Skip when: quota display per account (usage screen)

# Problem
- The loop ran for about four hours before anyone saw it. Cost totals did not show it: `crow-cost-audit` has no figure for summaries or growth.

# Scope
- In:
  - `bin/crow-cost-audit`: per day and model, the number of summaries, calls per summary, tokens added per call, tokens written per reload, and the top tool outputs by kind. Port `local/state/leak2.py` and `leak4.py`.
  - Core: a session or run with 3 summaries in 60 minutes raises one notice naming it, its account and its largest outputs. Thresholds in `local/policy.yaml`. One notice per session.
  - The weekly rollup prints the per-model line.
- Out:
  - Stopping a session by itself. The notice informs, the owner decides.

# Acceptance criteria
- AC1: The report for 2026-12-22 gives the figures in the request, within 5%, for the same hours.
- AC2: A fixture with 3 summaries in 60 minutes raises one notice; a fourth raises none (test).
- AC3: A fixture with 2 summaries raises none (test).
- AC4: Merged to main.

# AC Traceability
- request-AC3 -> AC1, AC2, AC3. Proof: the report and the notice.
- AC1. Proof: `bin/crow-cost-audit --from 2026-12-22T01:00 --until 2026-12-22T15:10` gives 111 summaries (request: 108) and, for Opus 5.6, 10.2 calls per summary, 7.6k added per call, 40.8k per reload.
- AC2. Proof: `TestThreeSummariesRaiseOneNotice` in `tools/crow-core/internal/loopwatch` (also covers a restart).
- AC3. Proof: `TestTwoSummariesRaiseNone`, same package.
- AC4. Open: branch `mission/night-506` waits for the merge.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_092_usage_system_pass_sessions_fill_and_reload_too_fast`
- Related: `item_504_cap_large_tool_outputs_in_every_session`, `item_072_token_baseline_cache_split`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Shows whether 504 and 505 work, and catches the next model change the same day.

# Notes
- 2026-12-23 built on branch `mission/night-506`. The notice uses two existing routes: `notify-send` (as run signals) and a Butler line in Nest (as child reports). Neither pushes to the phone. Threshold defaults are in code; `loop_notice` in `local/policy.yaml` overrides them.
- 2026-12-22 proposed answer to "what happens when it is spotted", waiting on the owner: (1) at 3 summaries in 60 minutes core sends the session one note naming its largest outputs and asking it to read less, and the owner gets one notice; (2) at 5, a background run commits, writes a hand-off and stops, and core offers Continue in a fresh run; an interactive session is never stopped, the notice offers the wrap. Until the owner agrees, only the notice is in scope.
- Transcripts repeat a message once per content block: count each message id once.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-23T08:16:11.835246+00:00 | cdx | 3a36218364314d6fa0b015d294da6c29 | night-506 | succeeded |  |  |

