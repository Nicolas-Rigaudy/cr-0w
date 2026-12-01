## item_320_follow_up_watch_list_for_things_the_owner_asks_crow_to_keep_an_eye_on - Follow-up watch list for things the owner asks crow to keep an eye on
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
- Summary: "Keep an eye on X" from any session or Nest stores a watch (subject, how to check, until when); the idle or event run checks it and reports only when X changes.
- Keywords: watch, follow-up, keep an eye, reminder, inbox
- Use when: adding things for crow to follow over days.
- Skip when: one-off reminders with a fixed time.

# Problem
- Crow forgets what the owner asked it to follow. Dots alerts on things asked about earlier (a deal, a booking never made).

# Scope
- In:
  - `crow watch add|list|drop` writing local/state/watches.json; a Nest list with drop and an end date.
  - Each watch names a cheap check (command or source) and the last seen value; a change leaves an FYI inbox item.
  - Watches expire on their end date with a final item.
- Out:
  - Free web browsing without a named source.

# Acceptance criteria
- AC1: A watch added from the CLI or Nest is checked on each idle pass; a change leaves one inbox item.
- AC2: Expired watches close with a final item; tests cover add, change, expiry.

# AC Traceability
- req_074 AC3 -> this slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_074_dots_inspired_crow_reaches_the_owner_and_works_while_idle
- Primary task(s): (none yet)
- - Depends on: item_317_idle_read_only_watch_on_open_threads_and_sprint

# Priority
- Priority: Low
- Rationale: Useful once the idle watch runs.

# Notes
- Inspired by Dots follow-up alerts.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

