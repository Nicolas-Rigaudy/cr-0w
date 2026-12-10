## item_415_butler_is_the_front_desk_for_the_supervisor - Butler is the front desk for the supervisor
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-09 16:07:38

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
  - Owner pick 2026-12-09: small supervisor asks show in Butler's chat as one bold question plus numbered options (option 0 = recommendation), rendered as buttons; big asks (boards, long answers) stay in the Nest Inbox (Jarvis pattern, nexus #5).
  - Owner pick 2026-12-09: Butler stays the first conversation; a sidebar adds one read-and-reply thread for the supervisor and for each live child (from the registry). Forwarded lines show `<name> · agent`.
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
| 2026-12-10T14:28:31.621915+00:00 | cdx | ff14eb5871a34946ada81c43c48411b7 | item_415 butler front desk | succeeded |  |  |

# Progress
- Branch: `item-415-butler` (not merged; the item stays open until it lands on main).
- AC1: core `GET /api/state/children` + `POST /api/children/{id}/send` (`crow-children send`), MCP tools `children` / `child_send`; Nest thread per live child. Tests: `TestChildSend`, `test_send_to_a_live_child_records_the_message`.
- AC2: `butler.Announce` with an announced-id set, polled by `AnnounceAsks`; small asks render numbered buttons (0 = recommendation), big ones link to the Inbox. Tests: `TestAnnounceOnce`, `TestAnnounceSupervisorAsksOnce`, `TestDeskAskSize`.
- AC3: Butler run watching removed (`butler_watch.go` deleted). Test: `TestStartedWorkIsNotWatched`.
- Open: Nest typecheck, tests and `audit:scroll` not run in the build session (dependency install refused there); run them before merge. Thread strip placement (horizontal, above the chat) is a candidate for an owner board pick.
