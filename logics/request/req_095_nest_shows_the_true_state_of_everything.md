## req_095_nest_shows_the_true_state_of_everything - Nest shows the true state of everything
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 95%
> Confidence: 85%
> Complexity: High
> Theme: nest
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.

# AI Context
- Summary: Everything Nest shows has a true state. A finished thing leaves, a waiting thing says what it waits for, and a page never presents old or missing data as current.
- Keywords: nest, state, inbox, ask, draft, chat, message, pane, stale, notification
- Use when: a Nest screen shows a false, lost or old state, or when ordering the slices of the state machines plan.
- Skip when: the change is about how fast or how clearly an action button answers (`req_083_nest_answers_every_action_at_once`).

# Needs
- Everything Nest shows has a true state, the same on laptop and phone.
- Typed text and given answers are never lost.

# Context
- Source: vault `CR-0W/Research/2026-12-24 Nest state machines plan.md`. It holds the full state tables, the gaps by screen and the evidence.
- The owner approved it in the Inbox on 2026-12-24 (ask 20261224-090718-30fca8, "Yes, file the slices"), with the four defaults below.
- Owner decision: an ask whose session has ended stays in the Inbox, marked "session ended", with Dismiss and Answer anyway. The answer is saved for the next session.
- Owner decision: core stores the drafts. Laptop and phone both show the latest one.
- It is built as one list of steps with the approved action states plan, whose slices are called A1 to A9. Those belong to `req_083_nest_answers_every_action_at_once` and are not filed yet.

## Defaults approved with the plan
- A saved answer goes to an interactive session only, and waits without a time limit.
- A session question is treated like an ask when its session ends. A permission request simply ends.
- When both devices typed, the text that lost is kept once.
- Drafts expire after 14 days.

## The shared rule
Core decides the state and Nest displays it. Each kind of thing has a closed list of states.

| Thing | Open states | End states |
|---|---|---|
| Permission request | open, answering | answered, session ended |
| Ask or session question | open, answering, session ended, saved | delivered, dismissed, replaced |
| Message | sending, queued, unknown | delivered, failed |
| Reply | waiting, streaming | done, stopped, interrupted |
| Conversation | loading, live, not reachable | ended, cleared |
| Draft | empty, typed, sending, kept after a failure | cleared, expired |
| Pane | loading, ready, empty, stale since a time, error | none |
| Open sheet, detail or picked row | following, changed | gone |
| Connection | live, reconnecting, core restarting, down | none |
| Notification | sent | settled |

Three rules hold for all of them:
1. An end is final. An old read or a second source cannot reopen something that ended. Resuming an ended conversation starts a new live one.
2. The state belongs to the item. Changing screen, reloading or opening the phone shows the same one.
3. A failed read is shown as a failed read. It never looks like an empty list.

# Acceptance criteria
- AC1: An end is final. An answered, dismissed or ended thing never returns as open, and no action reaches an item other than the one shown.
- AC2: Typed text survives changing screen, a reload, a closed browser and a failed send, and shows on both devices.
- AC3: A failed read is shown as a failed read, old data shows its age, and no message is called failed without a refusal.
- AC4: A phone notice closes when its item ends.
- AC5: The look of the page states follows the owner's board pick, and a walk and a lint rule keep every state true.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Scope
- In: the board step and slices S1 to S8 of the plan.
- Out: the slices A1 to A9 of the action states plan, and what the open items in "Who owns what" keep.
- Risk: whether the phone lets core close a notice is not known. S7 starts with that trial.

# Companion docs
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- `tools/crow-core/internal/mission/ask.go`
- `tools/crow-core/internal/api/prompts.go`
- `tools/nest/src/ui/draft.ts`
- `tools/nest/src/data/feed.ts`

# Backlog
In execution order. S3 has two items: S6a needs its first step, and the rest of S3 needs S6a.
- `item_557_an_answered_question_stays_answered`: S1, step 2.
- `item_558_a_failed_butler_or_supervisor_message_keeps_its_words`: S3 first step, step 3.
- `item_559_boards_for_the_look_of_the_nest_page_states`: board step, step 5. Owner pick.
- `item_560_core_stores_the_drafts`: S6a, step 7.
- `item_561_asks_follow_the_session_that_asked`: S2, step 8.
- `item_562_every_nest_text_box_uses_the_shared_drafts`: S6b, step 12.
- `item_563_messages_and_chats_tell_the_truth`: S3, step 13.
- `item_564_nest_panes_say_how_fresh_they_are`: S4, step 15.
- `item_565_open_things_follow_their_item`: S5, step 16.
- `item_566_phone_notifications_settle_with_their_item`: S7, step 17.
- `item_567_a_guard_keeps_every_nest_state_true`: S8, step 18.

## Execution order of both plans
"Beside" means that it can run in parallel with the steps named.

| Step | Slice | Needs | Beside |
|---|---|---|---|
| 1 | A1, core tells the truth right after an action | nothing | 2, 3, 4 |
| 2 | S1, an answered question stays answered | nothing | 1, 3, 4 |
| 3 | S3 first step, a failed message keeps its words | nothing | 1, 2, 4 |
| 4 | Board step of the approved plan, look of the buttons | nothing | 1, 2, 3 |
| 5 | Board step of this plan, look of the page states | pick of step 4 | 6 to 8 |
| 6 | A2, core replies at once | A1 | 5, 7 |
| 7 | S6a, core stores the drafts | step 3 | 5, 6 |
| 8 | S2, asks follow their session | S1, A2, the ended-run question on main | 5 |
| 9 | A3, core says which actions are allowed | A2, S2 | 14 |
| 10 | A4, one action layer in Nest | A3, pick of step 4 | 14 |
| 11 | A5 Desk, A6 chat and butler, A7 the other screens | A4 | each other, 14 |
| 12 | S6b, every text box uses the drafts | S6a, A5 to A7 | 14 |
| 13 | S3, messages and chats tell the truth | A2, A6, S6a, pick of step 5 | 14 |
| 14 | A8, faster run list | A1 | 9 to 13 |
| 15 | S4, panes say how fresh they are | S3, pick of step 5 | 14 |
| 16 | S5, open things follow their item | A4, S2, S4, S6b, pick of step 5 | 17 |
| 17 | S7, notifications settle | S1, S2 | 15 |
| 18 | A9, then S8, guards | all of the above | none |

## Who owns what
| Open item | It keeps | This plan |
|---|---|---|
| The question of an ended run becomes an ask (item_553) | Runs, recording the answer, starting a fresh run | S2 builds on it |
| Chat and asks as fast as the terminal (item_332) | Speed, and the hidden prompt in one window | S1 fixes the return of the question in core. Its first criterion is checked again after S1 |
| Session chats open while the run list is slow (item_551) | Opening the chat. Code on main, item still open | S3 and S4 start from it |
| Mission row and steer box (item_497) | Queued and read notes to a mission | Nothing left here |
| One design for Inbox answer fields (item_485) | Size, look, shared fields | S6b adds the drafts |
| Compact confirm sheets (item_418) | Which confirms stay, and their look | S5 adds following the item |
| Butler messages wait out a login failure or a limit (item_548) | Holding and sending them | S3 shows their state |
| Push watchers (item_367) | New kinds of notice | S7 closes notices |
| Mission resumes never ask a decided question again (item_488) | Mission questions | Not touched |
| Smooth screens (item_249) | Render cost | Not touched |

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
