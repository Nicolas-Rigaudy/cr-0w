## item_337_hub_session_as_the_supervisor_that_receives_events - Hub session as the supervisor that receives events
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: High
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: hub, session, supervisor, receives, events
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- The hub learns about runs, limits and review comments only when the owner asks or a brief runs.

# Scope
- In:
  - Hub launch sets `cdx vision --set` to its account and `--fallback` from the accounts.yaml hub rank.
  - crow-core resolves `cdx vision --resolve` and sends one labelled message per event: run finished, signal, stall, limit hit, new review comment on the owner's MR.
  - Rate limit and batching so the hub is not flooded; quiet hours follow the owner rhythm.
  - Hub instructions: how to triage an event (dispatch, ask the owner, ignore) within the autonomy rules.
- Out:
  - New event sources beyond the five listed.

# Acceptance criteria
- A scratch run finishing produces one message in the hub session labelled with its source, and the hub acts or files it.
- With the hub account out of quota, the event reaches the fallback session.
- No event triggers an action that needs owner approval without asking.

# AC Traceability
- request-AC5 -> This backlog slice. Proof: A scratch run finishing produces one message in the hub session labelled with its source, and the hub acts or files it.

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

