## item_558_a_failed_butler_or_supervisor_message_keeps_its_words - A failed butler or supervisor message keeps its words
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 95%
> Confidence: 90%
> Progress: 0%
> Complexity: Low
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: First step of S3: a butler or supervisor message that fails puts its text back in the box.
- Keywords: nest, butler, supervisor, message, failed, text
- Use when: the words of a failed butler or supervisor message are lost
- Skip when: message states, queued marks or chat ends (rest of S3)

# Problem
- Butler, supervisor: A failed message loses its text.

# Scope
- In:
  - A failed butler or supervisor message puts its text back in the box, unless something new was typed.
- Out:
  - The rest of S3: message record, queued and unknown states, chat ends.
  - The shared draft store: S6a later takes over this path.
  - Holding a message during a login failure or a limit: it has its own item.

# Acceptance criteria
- AC1: A failed butler message is back in its box, and so is a failed supervisor message.
- AC2: Text typed since the send is never replaced.

# Transitions to test
One test per transition. Go tests cover core, component tests cover Nest.

| Transition | Test |
|---|---|
| sending to failed | Core refuses. The text is back in the box |

# AC Traceability
- request-AC2 -> This backlog slice. Proof: its acceptance criteria and transition tests.
- AC1 -> This item. Proof: to be recorded at build.
- AC2 -> This item. Proof: to be recorded at build.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_095_nest_shows_the_true_state_of_everything`
- Related: `item_548_butler_messages_wait_out_a_login_failure_or_a_limit`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Small, and the draft store needs it on main.

# Notes
- Source: vault `CR-0W/Research/2026-12-24 Nest state machines plan.md`, approved by the owner on 2026-12-24. Read sections 2 and 5 before building.
- Execution order: step 3, beside steps 1, 2 and 4 (section 4 of the plan).
- Files: `useButler.ts`, the butler and supervisor boxes.
- Own item and own branch: the draft store needs this step, and the rest of S3 needs the draft store.
- The criterion on both devices belongs to the rest of S3, once the shared draft exists.

# Dependencies
- (none)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
