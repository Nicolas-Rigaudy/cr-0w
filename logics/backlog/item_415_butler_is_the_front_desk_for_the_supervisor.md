## item_415_butler_is_the_front_desk_for_the_supervisor - Butler is the front desk for the supervisor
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
- Keywords: butler, front, desk, supervisor
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- Butler watches the runs it started itself and does not see children opened elsewhere.

# Scope
- In:
  - Butler announces supervisor Inbox items in its chat (one line naming the child and the question).
  - Butler lists children from the registry and messages them through the same commands.
  - Butler's own run watching is removed; the supervisor owns it.
- Out:
  - Butler persona and look.

# Acceptance criteria
- AC1: A child opened from a terminal chat shows in Butler, and Butler can message it.
- AC2: A supervisor Inbox item is announced once by Butler.
- AC3: Butler no longer receives run notices.

# AC Traceability
- request-AC5 -> This backlog slice. Proof: AC1: A child opened from a terminal chat shows in Butler, and Butler can message it.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_013_nest_supervisor_and_butler_split`
- Architecture decision(s): (none yet)
- Request: `req_086_nest_supervisor_butler_is_the_voice_a_headless_supervisor_agent_watches_the_work`
- Primary task(s): `task_043_orchestrate_the_nest_supervisor_and_butler_split`

# Priority
- Priority: Medium
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

