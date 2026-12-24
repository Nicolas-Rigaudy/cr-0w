## item_557_an_answered_question_stays_answered - An answered question stays answered
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 95%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Core marks a session question as answered, so it never returns under a new id and never takes a second answer.
- Keywords: nest, inbox, question, permission, prompt, identity, answered
- Use when: a question or permission request comes back after its answer
- Skip when: the ask outlives its session (S2) or the speed of asks (item_332)

# Problem
- Inbox: An answered session question comes back under a new id (reproduced), and core would take a second answer (dry run).
- Inbox: The other device still shows an answered question, and a reload forgets the mark.

# Scope
- In:
  - One identity for a question, shared by the hook and the transcript.
  - The answered mark lives in core, survives a restart and reaches every device.
  - Removal of the prompt files of dead processes.
- Out:
  - Asks whose session ended: S2.
  - Speed of chat and asks, and the hidden prompt in one window: they stay in the item on chat and asks as fast as the terminal.

# Acceptance criteria
- AC1: The reproduction described in section 8 of the plan, rebuilt as a permanent test, shows the question once, before the answer only.
- AC2: A second answer is refused with "already answered", and no key reaches the session.
- AC3: Laptop and phone both drop the row within 2 s of the answer, also after a reload.
- AC4: The hook and the transcript give one question the same identity. The same words in a new tool call are a new question.
- AC5: Prompt files of dead processes are removed. A live process keeps its file.

# Transitions to test
One test per transition. Go tests cover core, component tests cover Nest.

| Transition | Test |
|---|---|
| open to answering | An answer marks the question in core. A second window reads "answering" |
| answering to delivered | The session status is late by 1, 5 and 30 s. The question is never served again |
| answering to open | The key press fails. The question returns with the reason |
| delivered, second answer | Refused, no key sent |
| delivered, core restarts | The mark is still there after the restart |
| delivered, same words in a new call | A new open question appears |
| permission answered, then a question | The question shows and is not hidden by the first mark |

# AC Traceability
- request-AC1 -> This backlog slice. Proof: its acceptance criteria and transition tests.
- AC1 -> This item. Proof: to be recorded at build.
- AC2 -> This item. Proof: to be recorded at build.
- AC3 -> This item. Proof: to be recorded at build.
- AC4 -> This item. Proof: to be recorded at build.
- AC5 -> This item. Proof: to be recorded at build.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_095_nest_shows_the_true_state_of_everything`
- Related: `item_332_nest_chat_and_asks_update_as_fast_as_the_terminal`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: An answered question that returns can be answered twice. Nothing blocks the build.

# Notes
- Source: vault `CR-0W/Research/2026-12-24 Nest state machines plan.md`, approved by the owner on 2026-12-24. Read sections 2 and 5 before building.
- Execution order: step 2, beside steps 1, 3 and 4 (section 4 of the plan).
- Files: `bin/crow-prompt`, `bin/crow_lib.py`, `internal/api/prompts.go`, `internal/api/work.go`, `data/answered.ts`.
- The first criterion of the related item is checked again once this slice is on main.

# Dependencies
- (none)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
