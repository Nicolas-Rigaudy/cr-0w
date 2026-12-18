## item_484_runbook_notes_for_mcp_tokens_and_oversized_prompts - Runbook notes for MCP tokens on stdin and oversized prompts
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Low
> Theme: tooling
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Two tool changes need a runbook line. Tokens for MCP servers can go through stdin, and cdx refuses prompts over 1 MB.
- Keywords: mcp add-json, stdin, tokens, oversized prompts, runbooks, category robustness-security
- Use when: adding an MCP server with a token, or pasting large logs into a session.
- Skip when: MCP server choice.

# Problem
- Claude Code 2.1.327 adds `claude mcp add-json <name> -`. It reads the server JSON from stdin, so a token stays off the command line and shell history. local/runbooks/README.md has no such rule.
- cdx 0.27.20 refuses prompts over 1 MB and saves them under `~/.cdx/oversized-prompts/` in the remapped home. runbooks/long-sessions.md does not say so.

# Scope
- In:
  - S1 local/runbooks/README.md: add token-bearing MCP servers with `claude mcp add-json <name> -`, token from the keyring (`crow secret`).
  - S2 runbooks/long-sessions.md: the 1 MB refusal and where the prompt is saved.
- Out:
  - Changing existing MCP configs.

# Acceptance criteria
- AC1: Both runbooks carry the line.

# AC Traceability
- AC1 -> S1, S2. Proof: runbook diff.
- request-AC5 -> this item. Proof: AC1 to AC1.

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
- Rationale: Keeps tokens out of shell history.

# Notes
- Source: vault CR-0W/Tool updates/2026-11-23 (Claude Code 2.1.327) and 2026-11-30 (cdx 0.27.20).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
