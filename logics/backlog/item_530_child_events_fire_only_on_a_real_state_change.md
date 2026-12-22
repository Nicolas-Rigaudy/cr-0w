## item_530_child_events_fire_only_on_a_real_state_change - Child events fire only on a real state change
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 80%
> Progress: 100%
> Complexity: Low
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Stop the idle notice flood that wakes sessions about every minute.
- Keywords: child, events, idle, notice, supervisor
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- `emit_event` in `bin/crow_children.py` keys an event on id, state and `updated_at`. cdx refreshes that time while a session sits at its prompt, so each refresh is a new event and a full turn.

# Scope
- In:
  - Key on id and state only.
  - No idle event for a session the owner is in or one waiting on its own ask.
  - Events go to the supervisor, never into the session they describe.
  - A state that flips back and forth backs off: 10 minutes, 30, then hourly.
- Out:
  - Notice counts in the queue log: they come with the progress watch.

# Acceptance criteria
- AC1: A refreshed timestamp with the same state sends nothing.
- AC2: An attached session gets no idle notice.
- AC3: A flipping state backs off.

# AC Traceability
- AC1 -> this item. Proof: `test_a_refreshed_timestamp_with_the_same_state_sends_nothing`, `test_idle_then_idle_prompt_is_one_state`.
- AC2 -> this item. Proof: `test_a_session_the_owner_is_in_gets_no_idle_event`, `test_a_session_waiting_on_its_own_ask_gets_no_idle_event`.
- AC3 -> this item. Proof: `test_a_flipping_state_backs_off`.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_093_queue_flow_one_code_queue_and_a_daily_groomer`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Queue flow step 7 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.
- Built on branch `mission/night-530`. Left: land it, then the live checks.
- No dependency. It saves tokens now and can go first.

# Dependencies
- (none)
- 2026-12-22, night: on main `a938ed0e`, core restarted at 18:01. Before it, one failed child sent the same failure notice twice, 17 minutes apart. After it, no repeat, and four run endings added no false event. AC2 and AC3 rest on their tests.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T16:51:10.496815+00:00 | cdx | 8f29553ffcee4dc58f01c722551f8c21 | night-530-fix | succeeded |  |  |
| 2026-12-22T16:38:42.538016+00:00 | cdx | 5d4131469ccb471bbc618945c40440bd | night-530 | succeeded |  |  |

