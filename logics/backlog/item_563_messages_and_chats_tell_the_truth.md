## item_563_messages_and_chats_tell_the_truth - Messages and chats tell the truth
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 90%
> Confidence: 75%
> Progress: 0%
> Complexity: High
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Core records each sent message until the transcript shows it. A chat says when it ended or was cleared.
- Keywords: nest, chat, message, delivery, queued, failed, unknown, session ended, cleared
- Use when: a message state is false, lost or different between devices
- Skip when: the text of a failed butler message (first step of S3)

# Problem
- Chats: "Not delivered" after 20 s is false when the session is busy: 43 of 718 queued messages waited longer (counted).
- Chats: Messages on their way are lost on changing screen and unseen on the other device.
- Chats: A chat never says that its session ended or was cleared.
- Butler, supervisor: "Typing" stays on while core is away. Queued messages are not marked.

# Scope
- In:
  - Core keeps each sent message with an id until the transcript shows it. Chat, Desk and phone read the same record.
  - "Queued, the session is working" comes from the queue entries of the transcript. The 20 s limit goes away.
  - Retry appears on failed only. Unknown offers Check again.
  - A chat says "Session ended at 14:02" with Resume when core allows it, or "Cleared at 14:02".
  - A butler message held by a login failure or a limit is built by its own item (item_548). This slice shows it as queued with that cause.
- Out:
  - The first step of S3: it has its own item and branch.
  - Holding and sending butler messages during a login failure or a limit. This slice only shows them.
  - Queued and read notes to a running mission.
  - Opening a chat while the run list is slow: this slice starts from that work.

# Acceptance criteria
- AC1: A message sent during a 2 minute turn stays queued, lands once, and shows the same state on both devices.
- AC2: No message is called failed without a refusal from core or the session.
- AC3: A failed butler message is back in the box on both devices.
- AC4: "Typing" stops within 5 s of losing core.

# Transitions to test
One test per transition. Go tests cover core, component tests cover Nest.

| Transition | Test |
|---|---|
| sending to queued | The session is in a turn |
| sending or queued to delivered | The transcript shows it. Two identical messages in a row each match their own turn. Two messages joined into one turn are both delivered |
| sending to failed | Core refuses. The text is back in the box |
| sending to unknown | Core restarts during the send |
| unknown to delivered or failed | Check again reads the transcript and never sends |
| failed to sending | Retry sends once, also on a double tap |
| waiting to streaming to done | A normal reply |
| streaming to stopped | Stop during a reply |
| waiting or streaming to interrupted | The process or core goes away |
| loading to live or not reachable | The first read succeeds, then fails |
| not reachable to live | The next read succeeds |
| live to ended | The history stays readable, the box says why it is off |
| ended to live | Resume opens the new live conversation |
| live to cleared | A Clear from the other device shows its time |

# AC Traceability
- request-AC1 -> This backlog slice. Proof: its acceptance criteria and transition tests.
- request-AC3 -> This backlog slice. Proof: its acceptance criteria and transition tests.
- AC1 -> This item. Proof: to be recorded at build.
- AC2 -> This item. Proof: to be recorded at build.
- AC3 -> This item. Proof: to be recorded at build.
- AC4 -> This item. Proof: to be recorded at build.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_095_nest_shows_the_true_state_of_everything`
- Related: `item_548_butler_messages_wait_out_a_login_failure_or_a_limit`, `item_551_session_chats_open_while_the_run_list_is_slow`, `item_497_nest_mission_row_steer_box_work_strip`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: 43 of 718 queued messages were wrongly called not delivered.

# Notes
- Source: vault `CR-0W/Research/2026-12-24 Nest state machines plan.md`, approved by the owner on 2026-12-24. Read sections 2 and 5 before building.
- Execution order: step 13, beside step 14 (section 4 of the plan).
- Files: session send in core, `data/delivery.ts`, `Chat.tsx`, `Desk.tsx`, `useButler.ts`, the butler and supervisor boxes.

# Dependencies
- `item_560_core_stores_the_drafts`: S6a, not built yet. It brings the first step of S3 with it.
- `item_559_boards_for_the_look_of_the_nest_page_states`: board pick of the owner, open.
- Slice A2 of the action states plan (core replies at once): approved, not filed in Logics yet. Open.
- Slice A6 of the action states plan (chat and butler): approved, not filed in Logics yet. Open.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
