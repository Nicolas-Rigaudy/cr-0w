## item_539_unread_messages_survive_clear_and_a_core_restart - Unread messages survive Clear and a core restart
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 80%
> Progress: 100%
> Complexity: Medium
> Theme: butler
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Keep the owner messages the butler has not read across Clear and a core restart.
- Keywords: butler, clear, restart, queue, unread, lost
- Use when: building this fix.
- Skip when: the work is another part of `req_094`.

# Problem
- 12 of 74 owner messages were lost on 2026-12-22: 8 at Clear, 4 at a core restart.
- Unread messages live only in memory. `Clear` in `tools/crow-core/internal/butler/butler.go` empties the queue. `load()` restores the chat text and not what was unread.
- `item_520` covers a dead process and an account move, not these two cases.

# Scope
- In:
  - Save on disk which owner messages the model has read.
  - After a core restart, send the unread ones in order, with their time.
  - After Clear, send the unread ones to the new chat, except a stop order (owner decision 2026-12-22).
  - A message goes out once: no double delivery after a crash between send and save.
- Out:
  - Messages from agents and the core.

# Acceptance criteria
- AC1: Two unread messages at Clear reach the new chat in order, and a stop order does not.
- AC2: Two unread messages at a core restart are sent once the core is back, once each.
- AC3: Live: a message sent during a long turn, then a core restart, gets its answer.

# AC Traceability
- AC1 -> this item. Proof: `TestClearHandsUnreadMessagesToTheNewChatButNotAStopOrder` in `tools/crow-core/internal/butler/unread_test.go`.
- AC2 -> this item. Proof: `TestRestartSendsUnreadMessagesOnce` and `TestRestartDoesNotSendAMessageTheSessionShowsAsRead`, same file.
- AC3 -> this item. Proof: live check, still to run after landing.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_094_butler_fixes_after_the_22_december_review`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Fix 1 of 12.

# Notes
- Source: vault `CR-0W/Research/2026-12-22 Butler review.md`. Read the matching problem and fix before building.
- Files: `tools/crow-core/internal/butler/butler.go`, `steer.go`.
- Built on branch `mission/night-539`, not merged yet.

# Dependencies
- (none)
- 2026-12-22, night: on main `c15a84ed`, core and Nest live. AC3 in a test chat: a message unread at the restart was answered once, 2 seconds later. Clear with two unread messages: both moved to the new chat and were answered in order, once each. The message the butler had read and not answered at the restart got no answer and no note: owner question.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T16:57:27.648793+00:00 | cdx | f859430cd907457ebf504c327ef0932e | night-539-fix | succeeded |  |  |
| 2026-12-22T16:39:10.114266+00:00 | cdx | dcb537f9e4af423184e0b991d3ea9218 | night-539 | succeeded |  |  |

