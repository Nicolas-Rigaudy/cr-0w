## item_338_hub_and_repo_sessions_talk_both_ways - Hub and repo sessions talk both ways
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
- Keywords: hub, repo, sessions, talk, both, ways
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- After `crow handoff` the repo session and the hub are disconnected; the owner relays status by hand.

# Scope
- In:
  - crow handoff and crow term launch repo sessions with remote control on.
  - Handoff note tells the repo session to report milestones (MR opened, blocked, done) with `cdx send <hub> --from <project>`, the hub resolved by `cdx vision --resolve`.
  - Hub reads a repo session through `cdx conversation` and can send it follow-ups labelled crow.
- Out:
  - Repo-side hooks or rules (they stay in the repo).

# Acceptance criteria
- A handoff to a personal repo reports MR opened back to the hub without owner relay.
- The hub summarises the repo session from `cdx conversation` on request.

# AC Traceability
- request-AC6 -> This backlog slice. Proof: A handoff to a personal repo reports MR opened back to the hub without owner relay.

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

