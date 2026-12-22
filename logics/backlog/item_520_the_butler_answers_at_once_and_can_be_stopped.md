## item_520_the_butler_answers_at_once_and_can_be_stopped - The butler answers at once and can be stopped
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95
> Confidence: 95
> Progress: 90%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A message to the butler is answered in seconds while it works, and Stop or Escape cuts its turn.
- Keywords: butler, chat, interrupt, stop, escape, instant, background
- Use when: changing how chat messages reach the butler process
- Skip when: the send time line (item_508)

# Problem
- Owner, 2026-12-22: "fix butler messaging [...] it should be instantaneous" and "i have no way of interrupting butler like in a normal claude terminal".
- Measured that day: first replies after 400, 367, 335 and 278 s. `/stop` was read as text.
- Cause: core held every message until the running turn ended, and a turn waited on each shell command it ran.

# Scope
- In:
  - An owner message during an owner turn goes to the process at once, and the command the turn waits on moves to the background (`background_tasks` control request). Nothing is killed.
  - An owner message during a core turn cuts that turn. It runs again after the owner's answer.
  - Stop button, Escape in the message box and `/stop`. A process that ignores the stop is ended after 10 s.
  - Shell commands of the butler move to the background after 15 s.
  - Unread messages survive a process death or an account change.
- Out:
  - Design of the Stop button beyond the existing chat parts.

# Acceptance criteria
- AC1: A message sent during a long command is answered without waiting for its end, and the command completes (test and live run).
- AC2: Stop, Escape and `/stop` end the turn, and the next message is answered (test and live run).
- AC3: An owner message goes ahead of a core turn, which runs again after it (test and live run).
- AC4: No message is lost on a process death or an account change (test).
- AC5: Merged to main, core and Nest rebuilt, core restarted.

# AC Traceability
- owner ask -> AC1, AC2, AC3, AC4. Proof: `tools/crow-core/internal/butler/steer_test.go`, `tools/nest/src/data/butler.test.ts`.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Request: (none, owner ask in hub session 2026-12-22)
- Related: `item_508_the_butler_reads_each_message_as_of_when_it_was_sent`

# Priority
- Priority: High
- Rationale: Owner asked for it three times in one day.

# Notes
- 2026-12-22, live with claude 2.1.354 on Haiku. Message sent 6 s into a 25 s command: answered after 24.7 s on the old code, 2.1 s on the new. Command started after the message: 3.5 s. Stop: 2 s. The main butler runs a larger model, so its own thinking time comes on top.
