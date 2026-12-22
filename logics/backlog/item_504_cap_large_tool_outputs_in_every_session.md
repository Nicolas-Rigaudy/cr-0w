## item_504_cap_large_tool_outputs_in_every_session - Cap large tool outputs in every session
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90
> Confidence: 85
> Progress: 0%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 15:18:09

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

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
