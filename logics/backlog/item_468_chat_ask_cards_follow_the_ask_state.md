## item_468_chat_ask_cards_follow_the_ask_state - Chat ask cards follow the ask state
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: an ask card in a session chat reflects the ask's live state; an answered or cancelled ask shows as such, with no open-inbox link.
- Keywords: chat, ask, cards, follow, state
- Use when: fixing or changing how Desk session chats render inbox ask cards.
- Skip when: the Inbox screen itself (item_463).

# Problem
- The R1 session chat (h-20261216-094840-22aa) still shows an "open inbox" card for ask 20261215-155330-af4543 (supervisor-card layout boards), answered on 2026-12-15 17:38.
- The card is drawn from the chat line alone and never reads the ask's current state, so the owner is sent to a closed ask.

# Scope
- In:
  - chat ask cards look up the ask by id and render open, answered (with the answer summary) or cancelled.
  - only an open ask offers the open-inbox link.
- Out:
  - the Inbox screen and its answer form (item_463).

# Acceptance criteria
- AC1: a chat card for an answered ask shows Answered and has no open-inbox link.
- AC2: a cancelled ask shows Cancelled; an open ask keeps the link.
- AC3: a vitest test per state, plus a live check on the R1 session chat.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.
- request-AC2 -> This backlog slice. Proof: promotable backlog item.
- request-AC3 -> This backlog slice. Proof: delivery chain includes a task-ready backlog item.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: owner-reported Nest bug, R2a with item_462 and item_463.

# Notes
- Reported by the owner via the hub 2026-12-17.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

## Closing note 2026-12-17
- Cause: the card read the ask only from the Inbox feed, which lists open rows. An answered ask was missing, so the card kept its "Open inbox" link.
- Fix: a card whose ask is no open Inbox row reads `GET /api/asks/{id}` and shows "Answered: <picks or words>" or "Cancelled."; the closed state is checked before the big-ask link.
- Tests: `src/ui/InboxAskMsg.test.tsx` covers answered, cancelled, open and unknown.
