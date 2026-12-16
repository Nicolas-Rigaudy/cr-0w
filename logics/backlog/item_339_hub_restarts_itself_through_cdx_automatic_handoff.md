## item_339_hub_restarts_itself_through_cdx_automatic_handoff - Hub restarts itself through cdx automatic handoff
> From version: 1.0.0
> Schema version: 1.0
> Status: Obsolete
> Understanding: 95%
> Confidence: 85%
> Progress: 85%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-15 12:06:21

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: hub, restarts, itself, through, cdx, automatic, handoff
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- Long hub sessions hit the 150k cap and need a manual /wrap and split.

# Scope
- In:
  - Enable `cdx config <hub account> handoff on` with a 120k-token threshold (owner OK 2026-12-09); hub launched in tmux.
  - The handoff request asks for the /wrap content; a hook or the next session copies the note into Open Threads and the vault.
  - crow-ctx cap and long-sessions runbook updated: fallback only.
- Out:
  - Repo sessions (they keep /wrap).

# Acceptance criteria
- A hub session crossing the threshold restarts in the same pane with a note, and Open Threads reflects it.
- No work is lost across the restart in a live trial.

# AC Traceability
- request-AC7 -> This backlog slice. Proof: A hub session crossing the threshold restarts in the same pane with a note, and Open Threads reflects it.
- AC1 (restart with a note, Open Threads reflects it): built, tested offline.
  - `crow hub` runs `crow-accounts handoff <account>` (`cdx config <name> handoff on`, `handoff-threshold` = percent of the reported window for 120k, 60% of 200k) and opens the hub in tmux `crow-hub-<account>` from a plain terminal (`bin/crow`).
  - cdx only reads its own status line record; both hub profiles use claude-hud, so no record existed. `bin/crow-statusline` feeds cdx's recorder, then prints the wrapped line; `crow-accounts handoff` chains it into the profile settings once.
  - `crow-ctx handoff-hook` files the note in the vault `Handoffs/`, keeps one `Hub handoff` line under `## Crow` in Open Threads, logs it and tells the new session to fold the note in. `crow-ctx handoff-file <note>` does it by hand.
  - CLAUDE.md tells the hub to answer the `cdx-handoff-*` request with the /wrap inventory. runbooks/long-sessions.md and crow-ctx mark the cap and the manual split as fallback.
  - Tests: `tests/test_crow_handoff.py` (11) and two hub launch tests in `tests/test_crow_launch_pick.py`; 43 pass with the launch suite, 165 with crow_lib/ctx/guard.
- Withdrawn 2026-12-10 (item_417_terminal_hub_is_a_plain_chat): the hub no longer supervises, so the restart that kept the supervisor alive is withdrawn. The context handoff stays as plain-chat context hygiene, and the live trial below is no longer a supervision criterion.
- AC2 (no work lost in a live trial): pending owner. The run cannot restart the live hub (rk1). Next `crow hub` launch applies the config; check the first handoff end to end.
- Pending owner: `.claude/settings.json` is not writable from the run. Add the UserPromptSubmit hook `"$CLAUDE_PROJECT_DIR"/bin/crow-ctx handoff-hook` (timeout 10). Signal sent.
- Pre-existing, unrelated: `tests/test_crow_modules.py::test_shared_fixture_cases` fails with or without this change (core config fixture).

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_010_crow_multi_agent_channel`
- Architecture decision(s): (none yet)
- Request: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`
- Primary task(s): `task_036_orchestrate_the_crow_multi_agent_channel`

# Priority
- Priority: Medium
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-09T12:58:13.577480+00:00 | cdx | 452be41714a64f0fb044b82722671765 | hub restarts itself at 120k (item_339) | succeeded |  | committed on main; live trial and settings.json hook left to the owner |

# Notes
- Withdrawn as Obsolete on 2026-12-16: Withdrawn in its body on 2026-12-10; the hub handoff is item_450
