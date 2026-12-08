## item_400_thread_freshness_threads_only_hold_work_not_tracked_in_logics_brief_asks_about_stale_ones - Thread freshness: threads only hold work not tracked in Logics, brief asks about stale ones
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Open threads hold only work not tracked in Logics; a recurring check asks the owner short questions about threads it can't verify.
- Keywords: thread, freshness, threads, only, hold, work, not, tracked, logics, brief, asks, about, stale, ones
- Use when: Thread list grows stale.
- Skip when: Logics item status (Logics is its own tracker).

# Problem
- Threads duplicated Logics items and went stale (57 closed on 08/12). Owner rule 08/12: threads only for things not in Logics, else two places to track.

# Scope
- In:
  - wrap, eod and brief: never add a thread for something with a Logics item; link the item instead.
  - A thread older than 7 days with no update: brief asks the owner one short yes/no (done / still on / drop) via AskUserQuestion or the Nest ask dock.
  - Closed threads move to Closed Threads.md with a reason (format used 08/12).
- Out:
  - Live checks against MRs/mail (item_399).

# Acceptance criteria
- AC1: wrap/eod/brief skills state the rule.
- AC2: Brief asks about stale threads, at most 3 per day.
- AC3: Answers close or refresh the thread with an archive line.

# AC Traceability
- AC1 -> owner check. Proof: (pending)
- AC2 -> owner check. Proof: (pending)
- AC3 -> owner check. Proof: (pending)

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Created 2026-12-08 from the open-threads cleanup.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

