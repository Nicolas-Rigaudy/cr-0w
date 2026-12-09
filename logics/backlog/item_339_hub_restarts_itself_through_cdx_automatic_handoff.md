## item_339_hub_restarts_itself_through_cdx_automatic_handoff - Hub restarts itself through cdx automatic handoff
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-09 13:58:06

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
