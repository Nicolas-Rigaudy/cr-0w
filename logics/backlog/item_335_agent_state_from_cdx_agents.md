## item_335_agent_state_from_cdx_agents - Agent state from cdx agents
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: agent, state, cdx, agents
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- Deck and Nest infer state from /proc and transcripts; limit-cut sessions are found after the fact.

# Scope
- In:
  - Turn on `--agent-state` for all accounts.
  - crow-runs agent rows and crow json read `cdx agents --json`; /proc stays only for pids and cwd.
  - crow rescue and the sessions section use the limit state and reset_at.
- Out:
  - Nest visual changes beyond showing the new states.

# Acceptance criteria
- Deck and Nest states match `cdx agents` for a live working, waiting and done session.
- A limit-cut session appears in the sessions section with its reset time without a transcript scan.

# AC Traceability
- request-AC2 -> This backlog slice. Proof: Deck and Nest states match `cdx agents` for a live working, waiting and done session.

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

