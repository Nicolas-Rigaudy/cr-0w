## item_346_several_hub_chats_and_butler_share_one_supervisor - Several hub chats and Butler share one supervisor
> From version: 1.0.0
> Schema version: 1.0
> Status: Obsolete
> Understanding: 80
> Confidence: 75
> Progress: 0%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-10 15:33:45

# AI Context
- Summary: Any hub chat, and Butler, can see and talk to every child; one supervisor owns the events.
- Keywords: hub chats, butler, front-end, supervisor, single voice
- Use when: Running more than one hub chat, or talking to crow through Butler.
- Skip when: Butler's voice and look.

# Problem
- The owner wants to talk to a single chat that supervises everything, or to several hub chats that all see the same work.
- Today each child is known only to the hub chat that opened it.

# Scope
- In:
  - A shared child registry in local/state (child, parent chat, account, state, last event).
  - Events go to the Vision supervisor (item_337). Any other hub chat or Butler lists children and sends to them through the same commands.
  - Owner-only questions go to the chat the owner used last, or to Butler or Nest when no chat is live.
  - One-chat mode: the owner only talks to the supervisor, and the hub starts and steers everything else.
- Out:
  - Two supervisors deciding on the same event.

# Acceptance criteria
- A child opened from chat A shows in chat B and in Butler, and chat B can message it.
- With two hub chats live, each event is handled once.
- With no hub chat live, an owner question reaches Butler or Nest.

# AC Traceability
- request-AC10 -> This backlog slice. Proof: A child opened from chat A shows in chat B and in Butler, and chat B can message it.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_010_crow_multi_agent_channel`
- Architecture decision(s): (none yet)
- Request: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`
- Primary task(s): (none yet)
- Superseded by: `item_417_terminal_hub_is_a_plain_chat`

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Superseded 2026-12-09
- Owner moved supervision to Nest: replaced by req_086 (item_414 for 345, items 411/413/415 for 346). Do not build; item_417 closes this.
