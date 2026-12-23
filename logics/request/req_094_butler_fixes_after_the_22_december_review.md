## req_094_butler_fixes_after_the_22_december_review - Butler fixes after the 22 December review
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 95%
> Confidence: 85%
> Complexity: High
> Theme: butler
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.
> Indicators reviewed: 2026-12-23 14:49:09

# AI Context
- Summary: Stop lost messages, slow answers and self-inflicted cuts in the butler chat, then make the Desk and the queue true. Plan approved by the owner on 2026-12-22.
- Keywords: butler, lost messages, latency, wrap, restart, land, desk
- Use when: building or ordering any fix of the butler review.
- Skip when: the queue flow itself (req_093) or the reload cost (req_092).

# Needs
- Every message the owner sends gets an answer, and fast.
- The owner does not have to talk to the butler because something broke.

# Context
- Source: vault `CR-0W/Research/2026-12-22 Butler review.md`. It holds the evidence, the causes and the plan.
- On 2026-12-22, 12 of 74 owner messages never reached the butler.
- Owner decisions, 2026-12-22: after Clear, unread messages go to the new chat except a stop order. A core restart waits for the current turn and landing, with a "restart now".
- Filing these items starts nothing.

# Acceptance criteria
- AC1: No owner message is lost over Clear, a core restart or a dead process.
- AC2: A state question gets its full answer within 10 s, nine times out of ten.
- AC3: One finished run lands from the button, and a message and a Stop work during a long command (`item_508`, `item_509`, `item_520`).
- AC4: A wrap ends with no prompt to the owner.
- AC5: A core restart cuts no turn and no landing unless the owner asks for it.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Companion docs
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- `tools/crow-core/internal/butler/butler.go`
- `tools/crow-core/internal/butler/steer.go`
- `tools/crow-core/butler_cmd.go`
- `bin/crow-butler-guard`

# Backlog
Execution order. Fix 3 has no item: try the live fixes once (`item_508`, `item_509`, `item_520`), then close their docs. It comes before fix 6.
- `item_539_unread_messages_survive_clear_and_a_core_restart`: fix 1. Unread messages survive Clear and a core restart.
- `item_540_the_butler_gives_a_full_answer_within_10_seconds_on_state_questions`: fix 2. Full answer within 10 s.
- `item_541_the_wrap_saves_open_threads_without_asking_the_owner`: fix 4. Wrap without taps.
- `item_542_a_core_restart_waits_for_the_butler_turn_and_any_landing`: fix 5. Safe core restart.
- `item_543_land_shows_every_failure_its_step_and_the_elapsed_time`: fix 6. Land shows every failure.
- `item_544_butler_rules_for_numbered_asks_open_questions_and_claims`: fix 7. Butler working rules.
- `item_545_the_desk_closes_a_row_once_its_commits_are_on_main`: fix 8. Desk closes landed rows.
- `item_546_cancel_on_an_inbox_question_asks_for_confirmation`: fix 11. Confirm before Cancel.
- `item_550_the_land_button_in_nest_must_work`: a tap on Land always lands, waits its turn or says what to do.
- `item_551_session_chats_open_while_the_run_list_is_slow`: a session chat opens and Desk keeps its rows while the run list is slow.

Already filed under other requests:
- Fix 9: `item_507`, a session waiting on its own agent shows as working.
- Fix 10: `item_526` and `item_527`, slots that ignore sessions waiting on the owner. After `item_525`.
- Fix 12: `item_505` and `item_506`, smaller reload and loop notice after a summary.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
