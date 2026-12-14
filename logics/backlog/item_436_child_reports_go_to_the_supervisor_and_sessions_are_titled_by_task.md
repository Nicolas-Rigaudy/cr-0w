## item_436_child_reports_go_to_the_supervisor_and_sessions_are_titled_by_task - Child reports go to R4-VN, and sessions are titled by their task
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 80
> Confidence: 75
> Progress: 0%
> Complexity: small
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: `crow talk` reports from child sessions reach the supervisor, never whichever hub session holds the vision target; Desk titles sessions from their task.
- Keywords: crow talk, vision, routing, supervisor, session title, Desk
- Use when: changing where child reports land or how Desk names a session.
- Skip when: Inbox ask answers (they go back to the asking session, which is correct).

# Problem
- 2026-12-11: a mail-drafting hub session (the vision holder) received the weekly and workflow-audit reports from cr-0w child sessions. Reports addressed to the hub resolve to the vision target, which is any live hub session on the vision account.
- Desk titles that session "cr-0w: ask-the-owner.md, owner-prefs.md" (files it touched) instead of its task.

# Scope
- In:
  - Child reports to the hub go to R4-VN when it is up; Butler shows the owner a one-line digest. The vision target is the fallback only when R4-VN is down.
  - Desk takes a session title from the hand-off task, the first owner prompt or an ask title, before touched files.
- Out:
  - Answers to a session's own Inbox ask: unchanged.

# Acceptance criteria
- AC1: A child's `crow talk` "done" report lands in R4-VN's thread and as one Butler line, not in a hub or other cr-0w session.
- AC2: With R4-VN down, the report still reaches the vision target.
- AC3: The mail-drafting session case: a session whose asks are mail drafts is titled from its task, not from touched files.

# Links
- Request: `req_088_every_agent_knows_the_cr_0w_workflow_in_every_project` (AC7, AC9)
