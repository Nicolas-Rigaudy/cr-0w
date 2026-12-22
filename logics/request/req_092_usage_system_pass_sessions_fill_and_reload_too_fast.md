## req_092_usage_system_pass_sessions_fill_and_reload_too_fast - Usage system pass sessions fill and reload too fast
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90
> Confidence: 85
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.

# AI Context
- Summary: Sessions on the latest models fill with file dumps, summarise about every 10 calls and reload about 41k tokens each time. Fix our side: cap outputs, trim the reload, watch the loop, then size the summary window.
- Keywords: usage, system, pass, sessions, fill, reload, too, fast
- Use when: working on token usage, compaction or context size
- Skip when: choosing a model: the owner keeps the latest one

# Needs
- Use far fewer tokens for the same work, on the latest models. Owner decision 2026-12-22: no downgrade to Opus 5.5; the system is what gets fixed.

# Context
Measured on 2026-12-22 up to about 15:10, all accounts, from the transcripts (token counts of outputs are characters / 4):
- 108 summaries in the day, against 5 to 39 on the days from 12-14 to 12-21.
- Opus 5.6 adds 7.6k tokens per call after the first, against 1.8k on Opus 5.5 the same day at the same effort. It calls 1.9 tools per reply against 1.1. The work differed between the two, so part of the gap may be the tasks.
- Opus 5.6 cache writes: growth 58%, reloads after a summary 36% (about 41k each), first calls the rest. No cache misses.
- A session restarts at about 57k and summarises at about 118k: about 60k of room, about 10 calls.
- 78% of the tool text in 5.6 sessions is shell file dumps (`cat`, `sed`, `head`): 2.36M of 3.04M. Results over 1k tokens are 44% of the calls and 91% of the text. `work.go` came up in 50 results over 1.5k, `Desk.tsx` in 46, `owner-prefs.md` in 25.
- core `brief`, `usage` and `children`: 37 calls, 171k tokens, about 4.6k each.
- Screenshots are not in these figures. In the shared kit session one reply opened 10 of them and added 37k.

# Acceptance criteria
- AC1: No single tool result puts more than the agreed cap in a session, and the full output stays readable on disk.
- AC2: The reload after a summary is at least 30% smaller than 41k.
- AC3: Summaries and growth per call are reported per day and model, and a fast loop raises one notice.
- AC4: Over three working days after items 504 and 505 land, calls per summary on the latest Opus are at least 25 (10 on 2026-12-22), with no drop in finished work.
- AC5: The summary window is set from a measured comparison, not a guess.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

Out of scope: changing model or effort. Risk: a cap that is too low makes agents read a file in more calls, so item 504 measures calls as well as tokens.

# Companion docs
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- `runbooks/long-sessions.md`, `runbooks/cost-audit.md`, `bin/crow-ctx`, `bin/crow-cost-audit`
- Analysis scripts, local only: `local/state/leak2.py`, `local/state/leak4.py`

# Backlog
Order:
1. `item_504_cap_large_tool_outputs_in_every_session`: the largest part.
2. `item_506_track_summaries_and_context_growth_and_warn_on_a_fast_loop`: can run beside 504.
3. `item_505_trim_what_a_session_reloads_after_each_summary`: after 504 or beside it, no shared files expected.
4. `item_394_shorter_agent_sessions_to_cut_tokens_per_reply`: the summary window test, last, once 504 and 505 are live.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

