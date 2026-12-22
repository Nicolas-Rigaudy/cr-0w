## item_508_the_butler_reads_each_message_as_of_when_it_was_sent - The butler reads each message as of when it was sent
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95
> Confidence: 95
> Progress: 100%
> Complexity: Low
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Tell the butler when a queued message was sent and which reply the owner had seen by then.
- Keywords: butler, reads, each, message, sent
- Use when: changing how chat turns are queued or tagged
- Skip when: agent messages or core notices

# Problem
- Owner, 2026-12-22: "you read my messages not in context of when i sent them again, you still haven't fixed this? put it at the top of the queue."
- Cause: `butler.go` `Say` queues a message typed while a turn runs, and `send` delivers it when that turn ends. The `turn` struct has no send time. The butler gets the message right after a reply the owner had not seen, and reads it as an answer to that reply.
- Seen the same day: "shared kit is not idle" was delivered at 15:18:29, one second after the reply of 15:18:28. "what's the restart?" was delivered at 15:20:42, the same second as the reply before it. It was about an earlier reply; the butler answered about the wrong restart.

# Scope
- In:
  - `turn` keeps the send time and the last butler message the owner could see at that moment. Text still streaming counts as partly seen.
  - A queued turn reaches the butler with one line before the owner's words: the time it was sent, that it was sent before the last reply (or replies) finished, and the first words of the last finished reply at that time.
  - Several queued messages keep their order, each with its own line.
  - The butler persona says how to read the line: answer against what the owner had read then, and say so when the later reply already answers it.
  - The transcript shown in Nest keeps the owner's words only.
- Out:
  - Interrupting a running turn.
  - Marking on the owner's bubble in Nest: a design choice, ask first.

# Acceptance criteria
- AC1: A message sent while a turn runs is delivered with its send time and the last finished reply at that time (test).
- AC2: A message sent while the butler is free carries no such line (test).
- AC3: Two messages queued in one turn each carry their own line, in order (test).
- AC4: A turn sent again on another account after a usage limit keeps its line (test).
- AC5: The Nest transcript does not show the line (test).
- AC6: Merged to main, core rebuilt and restarted.

# AC Traceability
- owner ask -> AC1, AC2, AC3, AC4, AC5. Proof: butler tests.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (none, owner ask in hub session 2026-12-22)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Owner put it at the top of the queue, before 507, 506, 492, 493 and 505.

# Notes
- 2026-12-22: cause read in the code and matched to the transcript times.
- 2026-12-22: built on branch `mission/item-508-message-timing`, not merged. AC1 to AC5 are covered by `tools/crow-core/internal/butler/asof_test.go`. AC6 is open: merge, rebuild and restart core. The line sits after the surface tag, which `bin/crow_approval.py` reads as the message prefix. Core turns carry no line.
- 2026-12-22, evening: AC6 done. Landed at 16:44, core built at 16:45 and restarted at 16:46.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T14:59:39.892390+00:00 | cdx | 0075460a9bfd44589c1b4b9a56d58cfa | item-508 butler reads messages as of when sent | succeeded |  |  |

