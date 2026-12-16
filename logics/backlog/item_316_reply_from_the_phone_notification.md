## item_316_reply_from_the_phone_notification - Reply from the phone notification
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 60%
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
- Branch `item-316-phone-reply`, cut from main on 2026-12-16 (phone push, item_178, had no build yet: its branch sat on main with no commits). Commits: 2ac6cc25 (Nest service worker), 2e0c5bcc (core reply rules). Not on main yet.
- Built:
  - `tools/nest/public/sw-reply.js`: verbs to at most two buttons (one-tap approve/go/ok first, then answer/msg), the click posts to `POST /api/missions/{id}/answer` with `{item, verb, version, text?}` and the X-Crow header. A 409 (stale version), a hard item, a verb the item lacks, a text verb with no typed reply or a network error opens `/inbox?item=<id>`.
  - `sw.js` is now a module service worker (`register('/sw.js', { type: 'module' })`) with `push` and `notificationclick` handlers. The push handler is a minimal shower that item_178 may extend.
  - `tools/crow-core/internal/notify`: `ReplyOf(row, scope, text)` builds the payload part `{item, mission, version, verbs, hard}`. Hard: an approval outside the personal scope, a push/merge/MR/PR/mail/Teams/int/prod word in the ask or text, a row that is not an open mission row, or no reply verb. The service worker only answers when `hard` is exactly false.
- Tests: `src/phone/swReply.test.ts` (13, vitest, AC1 and AC2), `internal/notify/reply_test.go` (5). Nest 774/774 and core 509/509 pass; `vite build` emits `sw-reply.js`.
- Remains:
  - item_178 must call `notify.ReplyOf` for each push and put its fields in the payload with `kind` and `title`. Nothing sends a push until then.
  - Real phone test on the owner's Fold (AC3) waits for item_178 delivery.
  - Inline text reply: Chrome on Android does not ship `type: 'text'` notification actions, so `textReply` stays off and Answer opens the item. Turn it on if a platform supports it.
  - Ask rows (`/api/asks/{id}/answer`), signals and followups show Open only.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-16T00:35:19.523447+00:00 | cdx | d05f92ee6f3d43a1a2b19c4c6f7fbb01 | item-316-phone-reply | running |  |  |

# R1 landing 2026-12-16
- Merged to main by 26fa594d. sw.js keeps the item_178 notice (icon, badge, tag, /inbox fallback) and adds the reply buttons from sw-reply.js. Left: see Remains above.
- 2026-12-16 roadmap driver (road_003 R1): stays open: continues in road_003 R2a.
