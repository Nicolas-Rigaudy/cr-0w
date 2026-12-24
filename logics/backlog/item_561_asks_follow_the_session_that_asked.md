## item_561_asks_follow_the_session_that_asked - Asks follow the session that asked
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 95%
> Confidence: 80%
> Progress: 0%
> Complexity: High
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: An ask whose session ended stays in the Inbox with Dismiss and Answer anyway. The saved answer goes to the next session once.
- Keywords: nest, inbox, ask, session ended, saved answer, dismiss
- Use when: an ask outlives the session that asked it
- Skip when: the question of an ended background run (item_553)

# Problem
- Inbox: An ask does not say its session ended. 13 of 188 answers came after the session had gone and reached no one (counted).
- Inbox: A dropped ask leaves no line in Done today.

# Scope
- In:
  - The ask records the conversation as well as the process. A resumed or relaunched session is recognised as the same one.
  - Core compares open asks with the session list each time it reads it.
  - A session question whose session ended is kept as an ask in the state "session ended". A permission request ends, because nothing can use the approval.
  - Asks from ended runs keep the rules of their own branch: record, or start one fresh run. They never get Answer anyway.
  - The saved answer uses the pending record of A2 and the delivery that exists in `ask.go`.
- Out:
  - Asks of ended runs: recording the answer and starting one fresh run belong to the item on a question that outlives its run.
  - Mission questions.
  - The final look of the mark and its buttons, until the board pick.

# Acceptance criteria
- AC1: Ending a session marks its ask by the second good read of the session list. The ask stays in the Inbox and in the badge.
- AC2: Answer anyway saves the answer, and the next interactive session of the project receives it exactly once.
- AC3: Dismiss removes the ask from both devices and sends nothing.
- AC4: A failed read of the session list marks no ask.
- AC5: Every end shows in Done today with its time and reason. Existing asks still open and read correctly.

# Transitions to test
One test per transition. Go tests cover core, component tests cover Nest.

| Transition | Test |
|---|---|
| open to answering | The reply is at once, the delivery runs behind it |
| answering to delivered | The live session receives the text once |
| answering to open | The send fails with the session alive |
| answering to saved | The session ends between the tap and the send |
| open to session ended | One good read keeps it open, the second marks it. A failed read in between does not count |
| session ended to open | The same conversation comes back under a new process |
| session ended to saved | Answer anyway from laptop and phone at once saves one answer |
| session ended to dismissed | The row leaves both devices, no text is sent |
| saved to delivered | Resumed conversation first, else the next interactive session. A background run and a session of another project get nothing. A core restart during the send does not send twice |
| saved to dismissed | A later session gets nothing |
| open or session ended to replaced | A second ask with the same title from the same conversation. The same title from another session replaces nothing |
| run ended | An ask of an ended run shows its own options and no Answer anyway |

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
- Related: `item_553_a_question_outlives_its_run_and_its_answer_starts_fresh`, `item_488_mission_resumes_stay_warm_and_never_re_ask_a_decided_question`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: 13 of 188 answers reached no one.

# Notes
- Source: vault `CR-0W/Research/2026-12-24 Nest state machines plan.md`, approved by the owner on 2026-12-24. Read sections 2 and 5 before building.
- Execution order: step 8, beside step 5 (section 4 of the plan).
- Files: `internal/mission/ask.go`, the ask routes in `internal/api/actions.go`, `ask_cmd.go`, Inbox rows, Done today, `runbooks/ask-the-owner.md`.
- The core part and plain rows are built without the board pick. The pick is written here when made.
- Default approved on 2026-12-24: a saved answer goes to an interactive session only, and waits without a time limit.
- Default approved on 2026-12-24: a session question is treated like an ask when its session ends. A permission request simply ends.
- The full state table, who the next session is and what it reads are in section 2 of the plan.

# Dependencies
- `item_557_an_answered_question_stays_answered`: S1, not built yet.
- `item_553_a_question_outlives_its_run_and_its_answer_starts_fresh`: built on branch `item-553-question-outlives-run`, not on main yet. This slice starts once it lands.
- Slice A2 of the action states plan (core replies at once): approved, not filed in Logics yet. Open.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
