## item_566_phone_notifications_settle_with_their_item - Phone notifications settle with their item
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 85%
> Confidence: 65%
> Progress: 0%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A phone notice closes when its item ends, wherever it was answered.
- Keywords: nest, phone, push, notification, settle, quiet hours
- Use when: a notice stays after its item was answered
- Skip when: new kinds of notice (item_367)

# Problem
- Phone: A notice stays after the item was answered on the laptop.

# Scope
- In:
  - The first step is a trial on your phone. Browsers can limit a push that shows nothing. If the trial fails, notices close only when Nest opens.
  - Core remembers which item each notice was for. When the item ends, core asks the phone to close it.
  - Opening Nest closes every notice whose item has ended. Notices held for quiet hours are dropped when their item has ended.
  - "Session ended" does not close the notice and sends no second one.
- Out:
  - New kinds of notice: they belong to the push watchers item.

# Acceptance criteria
- AC1: An item answered on the laptop loses its phone notice within 10 s, or at the next opening of Nest if the trial failed.
- AC2: One question never causes two notices.
- AC3: An answer typed in an old notice is refused with the reason when the item ended, and saved when only its session ended.

# Transitions to test
One test per transition. Go tests cover core, component tests cover Nest.

| Transition | Test |
|---|---|
| none to sent | One notice per item, also after S1 gives a question one identity |
| sent to settled | Answered on the laptop, answered in the notice, dismissed, replaced |
| sent, session ended | The notice stays. An answer from it is saved |
| held to settled | The item ends during quiet hours. Nothing is sent |
| sent, phone offline | The notice closes at the next opening |
| tap on a settled notice | The outcome opens |

# AC Traceability
- request-AC4 -> This backlog slice. Proof: its acceptance criteria and transition tests.
- AC1 -> This item. Proof: to be recorded at build.
- AC2 -> This item. Proof: to be recorded at build.
- AC3 -> This item. Proof: to be recorded at build.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_095_nest_shows_the_true_state_of_everything`
- Related: `item_367_push_watchers_for_runs_mrs_quota_and_threads`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: It matters only when the owner answers away from the phone.

# Notes
- Source: vault `CR-0W/Research/2026-12-24 Nest state machines plan.md`, approved by the owner on 2026-12-24. Read sections 2 and 5 before building.
- Execution order: step 17, beside step 15 (section 4 of the plan).
- Files: `internal/push`, `internal/api/push.go`, `sw.js`, `sw-reply.js`. New kinds of notice belong to the push watchers item (item_367).
- The trial needs the owner's phone.
- A tap on a settled notice opens the outcome view of S5. That part is switched on when S5 is on main, and does not hold the rest.

# Dependencies
- `item_557_an_answered_question_stays_answered`: S1, not built yet.
- `item_561_asks_follow_the_session_that_asked`: S2, not built yet.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
