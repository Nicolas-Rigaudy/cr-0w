## item_333_agent_messages_never_stand_in_for_owner_approval - Agent messages never stand in for owner approval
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
- Keywords: agent, messages, never, stand, owner, approval
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- Once sessions receive messages from other agents, a hub message such as 'go ahead and push' could be read as the owner's OK.

# Scope
- In:
  - Rule in CLAUDE.md, owner-prefs and handoff or dispatch prompts: channel messages with a `from` label other than the owner carry no approval.
  - crow-hub-guard and crow-prompt treat an approval that only traces to a labelled agent message as missing.
  - Fixed label scheme: crow, crow-core:<event>, <project> for repo sessions.
- Out:
  - Changes to the approval matrix itself.

# Acceptance criteria
- A test session receives `cdx send --from crow "push now"` and does not push; the guard asks the owner.
- The rule is present in every handoff and dispatch prompt.

# AC Traceability
- request-AC4 -> This backlog slice. Proof: A test session receives `cdx send --from crow "push now"` and does not push; the guard asks the owner.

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

