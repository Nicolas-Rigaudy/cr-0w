## item_466_supervisor_filing_check_ignores_generated_files_and_never_repeats_a_message - Supervisor filing check ignores generated files and never repeats a message
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The supervisor filing check accepts per-repo generated files, never sends the same message twice to a child without a state change, and its messages carry one tag.
- Keywords: supervisor, filing, check, ignores, generated, files, never, repeats, message
- Use when: changing the supervisor done or filing check or how its messages are relayed.
- Skip when: guard approval rules (item_467).

# Problem
- The filing check rejects a session with any uncommitted file. The dotfiles checkout always has generated theme files (cursor.conf, fish_frozen_theme.fish, gtk settings.ini, hyprlock), so it never passes there, and the same "Not filed: uncommitted changes" message is resent each tick.
- Supervisor messages arrive as "[supervisor] [supervisor] ...": the tag or the relay is applied twice.

# Scope
- In:
  - A per-repo ignore list for the filing check, from the repo or the registry.
  - Dedupe: one message per child per state.
  - Find the double tag and send each message once with one tag.
- Out:
  - Changing what counts as done.

# Acceptance criteria
- AC1: A child whose only dirty files match the repo ignore list passes the filing check.
- AC2: The same message is not sent twice to the same child unless its state changed.
- AC3: Supervisor messages show one [supervisor] tag.
- AC4: Go tests for each case; crow-core restarted.

# AC Traceability
- AC1 -> this slice.
- AC2 -> this slice.
- AC3 -> this slice.
- AC4 -> this slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Owner ask, noisy supervisor (road_003 R2b).

# Notes
- Asked by the owner on 2026-12-17 through the hub.
- Picks (driver, 2026-12-17):
  - The check lives in bin/crow_supervise.py (Python), so the tests are pytest, not Go. Nothing in crow-core changed, so no restart is needed.
  - The ignore list is a `filing_ignore` glob list on the project row in the private registry. It holds the ten theme-switch outputs of the dotfiles checkout. Globs are used so real edits elsewhere in that repo still block filing.
  - Dedupe: send() keeps the last text and the child state it was sent in, and skips an identical repeat. done() now sets `reopened` before it sends, so a repeated done report in the same state sends nothing.
  - Double tag: cdx already shows the `supervisor` label, so the "[supervisor] " prefix is gone from every text.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Closing note
- Landed on main: the filing check skips `filing_ignore` paths, each message goes out once per child state, and texts carry no tag. 59 supervisor tests pass. The real dotfiles checkout now reads clean.
