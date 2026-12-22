## item_504_cap_large_tool_outputs_in_every_session - Cap large tool outputs in every session
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95
> Confidence: 90
> Progress: 100%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Owner: crow
> Indicators reviewed: 2026-12-22 15:27:02

# AI Context
- Summary: Cap what one tool result can put in a session: a shell output limit on every account, smaller core answers, and a screenshot rule.
- Keywords: cap, large, tool, outputs, session
- Use when: changing output limits, core tool answers or how agents read files
- Skip when: the content reloaded after a summary (item_505)

# Problem
- 78% of tool text in Opus 5.6 sessions is shell file dumps. Results of 1k to 6k tokens carry 72% of the text, so the default limit never stops them.

# Scope
- In:
  - Shell limit: `BASH_MAX_OUTPUT_LENGTH` or the `bashOutputMaxChars` setting, applied to every account and to runs the way `bin/crow-ctx cap apply` does it. Confirm in the current Claude Code docs what each one limits and where the full output goes. Start at 8,000 characters (about 2k tokens) and adjust from the test.
  - Reading rule in `share/agent-rules.md`: search first, then read the lines needed; never print a file already read since the last summary.
  - core `brief`, `usage` and `children`: a short answer by default, full detail on request. Check who reads these tools before changing the default.
  - Screenshots: `runbooks/design-sessions.md` says at most 2 images per reply in the main session; board checks go to the `cr-0w-verifier` agent.
- Out:
  - Blocking `cat`. The limit is enough and a block breaks scripts.

# Acceptance criteria
- AC1: A 100 KB `cat` in a session and in a background run puts at most the cap in context, and the agent can still reach the rest (evidence from a transcript).
- AC2: The setting is on all allowed accounts and `crow doctor` or `crow-ctx cap check` reports a missing one (test).
- AC3: Default `brief`, `usage` and `children` answers are under 6 KB each on live data; full detail stays available (test).
- AC4: One task run twice, cap off and cap on, compared on tokens written, calls and result. The cap stays only if tokens drop and the result holds.
- AC5: Merged to main.

# AC Traceability
- request-AC1 -> AC1, AC2, AC3. Proof: the cap and its check.
- request-AC4 -> AC4. Proof: the paired run.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_092_usage_system_pass_sessions_fill_and_reload_too_fast`
- Related: `item_505_trim_what_a_session_reloads_after_each_summary`, `item_506_track_summaries_and_context_growth_and_warn_on_a_fast_loop`, `item_394_shorter_agent_sessions_to_cut_tokens_per_reply`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Growth is 58% of what Opus 5.6 writes, and most of its tool text is file dumps.

# Notes
- 2026-12-22 Research: vault `CR-0W/Research/usage-system-pass.md`. `bashOutputMaxChars` overrides `BASH_MAX_OUTPUT_LENGTH`. rtk saves 3.6% on file reads because it rewrites `cat` with no filter: try its structural preview for whole-file reads. If the cap is not enough, test one symbol-reading tool (Serena or a code intelligence plugin) on a paired task.
- 2026-12-22: figures in the request.
- 2026-12-22: built on branch `mission/item-504-output-cap`. Not merged. Stays open until its commits are on main.
- Setting: `bashOutputMaxChars` = 8000 in each profile's `settings.json`, written by `bin/crow-ctx cap apply`. Claude Code default 30,000, clamped to 4,000-128,000. When set, it replaces `BASH_MAX_OUTPUT_LENGTH`. A longer successful output is saved under the session's `tool-results/` and the session gets a preview of about 2 KB with the path. A failing command gets an excerpt of the cap size and no file. The Read tool has its own limit.
- AC1, 100 KB `cat`: 2,288 characters in context, then line 1500 read back from the saved file (headless session `8ff49a58-6a22-460c-a4ed-a60864f1cef4`). The default also saves an output this large.
- AC1, 20 KB `cat`: 19,999 characters with the default (`f1c1c442-27a7-4bd2-beaa-c4f741aadbcb`), 2,288 with the cap (`134e41a7-b40e-4ab3-b1b8-6dea6b6d7e5a`). With the cap in a settings file and a second `--settings` layer of permissions, the shape of a background run: 2,426 (`59e674f9-5a43-4396-a0e0-5ec373218d44`). Left: a real dispatched run after the apply.
- AC2: `crow-ctx cap check` and `crow doctor` report a profile without the setting (tests in `tests/test_crow_ctx.py` and `tests/test_crow_doctor.py`). Left: the apply on the live profiles.
- AC3, live data, bytes before and after: `usage` 24,601 to 2,683; `children` 24,601 to 5,359; `brief` at most 5,609 over its 12 sections (`dispatch`), was 24,601. 24,601 was a cut in the middle of a row; the raw answers were 314,232 (`usage`) and 106,918 (`children`). `id`, `part`, `full` and `offset` give the full detail (`tools/crow-core/mcp_short_test.go`). Only the MCP tools changed. Nest reads `/api/state/*` and keeps its data.
- AC4, one read-only code question on Opus 5.6, one run each side, started together:

| | Cap off (30,000) | Cap on (8,000) |
| --- | --- | --- |
| Tokens written to cache | 69,925 | 51,017 (-27%) |
| Output tokens | 2,505 | 3,100 |
| Tool calls | 8 | 14 |
| Replies | 7 | 7 |
| Tool text, characters | 91,306 | 43,040 |
| Cost | $0.67 | $0.52 |

  Both answers name the same functions and thresholds. The cap stays. One pair is a small sample: compare again on a week of real sessions. Sessions: `1b670cdc-f3f4-400a-b97c-f82a95b8ea78` (off), `0e1aaebe-d8e9-48ef-b44d-b57b4683c949` (on).
- After landing, from the main checkout: `bin/crow-ctx cap apply`, `bin/crow-ctx cap check`, `bin/crow agent-rules write`, then rebuild and restart core for the short answers. Undo the cap: `CROW_OUTPUT_CAP=30000 bin/crow-ctx cap apply`.
- 2026-12-22, evening: on main. AC1, real dispatched runs: in the seven transcripts of the night runs so far (items 510, 521, 530, 539), the largest tool result is 7,938 characters and 52 longer outputs were saved to a file. AC2: `crow-ctx cap check` shows output 8000 on every allowed account.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T14:40:33.865060+00:00 | cdx | 67e87e08a9cc4a98ba24a95318b485fe | item-504 cap large tool outputs | failed |  | budget |

