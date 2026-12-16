## item_316_reply_from_the_phone_notification - Reply from the phone notification
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The phone notification for an inbox item carries its verbs (Approve, Wait, Answer) so the owner replies without opening Nest.
- Keywords: push, notification, reply, actions, phone, pwa, inbox
- Use when: extending web push in core and the Nest service worker.
- Skip when: push delivery itself (item_178).

# Problem
- item_178 sends a push that opens the item. Dots answers from the notification itself, which is the fastest path on the phone.

# Scope
- In:
  - Notification actions from the item's verbs (at most two buttons, plus a text reply where the platform allows it).
  - The service worker posts the answer to the existing inbox answer endpoint at the item's version; a stale version opens the item instead.
  - Hard-rule items (work push, MR, mail, Teams) show only Open, never a one-tap approve.
- Out:
  - SMS, iMessage, voice.

# Acceptance criteria
- AC1: An inbox item with verbs shows them as notification actions; tapping one answers the item.
- AC2: A stale version or a hard-rule item opens Nest instead of answering.
- AC3: vitest on the service worker handler; a real phone test on the owner's Fold.

# AC Traceability
- req_074 AC1 -> this slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_074_dots_inspired_crow_reaches_the_owner_and_works_while_idle
- Primary task(s): (none yet)
- Depends on: item_178_phone_push_when_something_needs_the_owner

# Priority
- Priority: Medium
- Rationale: Side project; makes phone days faster.

# Notes
- Inspired by Dots notification replies (Nov 2026).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-16T00:35:19.523447+00:00 | cdx | d05f92ee6f3d43a1a2b19c4c6f7fbb01 | item-316-phone-reply | running |  |  |

