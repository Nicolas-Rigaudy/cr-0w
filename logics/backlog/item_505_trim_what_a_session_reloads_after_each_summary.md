## item_505_trim_what_a_session_reloads_after_each_summary - Trim what a session reloads after each summary
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90
> Confidence: 80
> Progress: 60%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 15:18:10

# AI Context
- Summary: Make the restart after a summary smaller: skill list, instructions, tool and connector lists, owner-prefs.
- Keywords: trim, session, reloads, after, each, summary
- Use when: changing what a session loads at start or after a summary
- Skip when: tool outputs during the work (item_504)

# Problem
- Each summary writes about 41k tokens again, 85 times on 2026-12-22 on Opus 5.6. Estimated parts: skill list 7k, instructions 4k to 8k, summary 3.7k, tool lists 2.6k to 4k, agent list 1k, connector instructions 1k to 2k. `owner-prefs.md` is 26 KB and sessions print it again.

# Scope
- In:
  - First, measure the parts from a real restart. The list above is estimated and does not add up to 41k; find the rest.
  - Skills: turn off the ones no crow session uses, per account or project. List them for the owner before turning any off.
  - Connectors: load only what a run kind needs (`atlassian`, `easel`, Claude Docs and Data are loaded everywhere today).
  - `CLAUDE.md` and the global agent rules repeat each other: keep each rule once.
  - `owner-prefs.md`: a short core of at most 6 KB, topic files read per task. No rule is lost.
- Out:
  - The summary window (item_394).

# Acceptance criteria
- AC1: The notes hold the measured parts of one restart, adding up to within 10% of the real figure.
- AC2: A restart in a cr-0w session writes at least 30% less than 41k, measured on 5 restarts.
- AC3: Every rule in `owner-prefs.md` before the change is still in it or in a topic file it names (checked line by line).
- AC4: The owner approved the list of skills and connectors turned off.
- AC5: Merged to main.

# AC Traceability
- request-AC2 -> AC1, AC2. Proof: measured restarts.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_092_usage_system_pass_sessions_fill_and_reload_too_fast`
- Related: `item_504_cap_large_tool_outputs_in_every_session`, `item_394_shorter_agent_sessions_to_cut_tokens_per_reply`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: 36% of what Opus 5.6 writes. Every session start gets it too.

# Notes
- 2026-12-22 owner: only the necessary tools loaded per session. Research: vault `CR-0W/Research/usage-system-pass.md`. Build it from the kind files (item_490): each kind names its tools, skills and connectors, and interactive sessions get a list per project. Levers: `skillOverrides`, `disableBundledSkills`, `disabledMcpServers`, `--strict-mcp-config`. Prefer `name-only` over `off` when unsure.
- Owner decision needed: the skills and connectors to turn off (AC4).

- 2026-12-23, branch `mission/night-505` (not on main). AC1: restart of ece2b05a at 2026-12-22T23:06 UTC wrote 51622 tokens. Parts in tokens, estimated from characters / 2.43: kept 16002, skills 10272, instructions 9932, summary 7435, tool names 3356, connector instructions 3138, agents 2379. They add up to 52514 (+1.7%).
- The rest the first list missed is the kept messages: the last turns Claude Code keeps after a summary. We cannot shrink them.
- AC2, live check after the landing: `bin/crow-ctx restarts --project cr-0w --since <landing time> --last 5 --parts`, median at most 28,700.
- AC3: drafts in `local/state/afk/505/` (core, topic files, `map.md`); `build.py` checks that all 87 rules moved word for word. The hub applies them.
- AC4: `local/state/afk/505/proposed-list.md`. Nothing is turned off. If all is accepted: about 12,000 tokens less per restart.
- Background runs already load no connector (`--strict-mcp-config`, `mcp: []` in every kind file). `CLAUDE.md` no longer repeats the shared agent rules; Codex runs read `share/agent-rules.md` first.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-24T10:55:21.585186+00:00 | inbox | ask-20261224-100122-b7c4bb | item_505: approve the list of skills and connectors to turn off (local/state/af… | closed |  | Owner's answer: Other: what's the default?? |
| 2026-12-23T08:06:11.774530+00:00 | cdx | deeb8f85a52046428fd565bda80e6759 | night-505 | succeeded |  |  |

