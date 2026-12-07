## item_378_core_pushes_changes_to_nest_instead_of_polling - Core pushes changes to Nest instead of polling
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 75%
> Progress: 0%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: crow-core streams section changes (SSE) to Nest; Nest refetches only what changed and drops the 5 s full poll.
- Keywords: sse, events, poll, feed, crow-core, sections
- Use when: changing how Nest learns that data changed.
- Skip when: button feedback (item_377).

# Problem
- Nest polls every section every 5 s; `/api/state` is 723 KB. A change elsewhere shows up to 5 s late, and unchanged polls re-render screens.
- item_375 wants core to fetch on demand; both need core to know which section changed and who listens.

# Scope
- In:
  - `GET /api/events` (server-sent events): one event per section whose content hash changed, plus inbox, runs and sessions.
  - Core watches the files it already reads (runs ledger, inbox, findings) and refreshes script sections on their TTL only while a client listens.
  - Nest: `feed.ts` refetches the named section on an event; poll fallback at 60 s; reconnect with backoff, `down` only after the stream and a fetch fail.
  - Ship behind the poll first, then drop the 5 s poll per section.
- Out:
  - WebSocket or two-way protocol
  - item_375 battery TTLs (it builds on this)

# Acceptance criteria
- AC1: A new inbox item, a run state change and a new session reach an open page within 2 s.
- AC2: Idle Nest page: under 50 KB per minute of API traffic (baseline measured first).
- AC3: Killing and restarting core: the page shows down, then recovers without a reload.
- AC4: Go tests for the event hub, vitest for the feed reacting to events.

# AC Traceability
- request-AC2 -> AC1-AC3.
- request-AC5 -> Notes. Proof: bytes per minute before and after.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_083_nest_answers_every_action_at_once`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Root of the lag between screens and real state; pairs with item_375.

# Notes
- Planned 2026-12-07 from the owner's feedback on Nest speed.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
