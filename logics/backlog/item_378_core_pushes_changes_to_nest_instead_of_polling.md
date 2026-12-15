## item_378_core_pushes_changes_to_nest_instead_of_polling - Core pushes changes to Nest instead of polling
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready to land
> Understanding: 95%
> Confidence: 85%
> Progress: 95%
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
- 2026-12-15 build, branch `item-378-core-push` (not on main yet):
  - `5049f299` core: event hub, `GET /api/stream` (SSE). `/api/events` was already the mission event log, so the stream took a new path. The hub runs only while a client listens: every 1 s it diffs section versions and sends `event: sections` with the changed names, plus a ping every 25 s. Script sources gained `Watch` paths (runs ledger, cdx agents dir, children ledger): a moved file refreshes the source before its TTL.
  - `5c0264fa` Nest: `stream.ts` (EventSource with 1/2/5/10 s reconnect backoff), `feed.refresh(names)` reads only the named sections, `useFeed` polls every 60 s when the stream exists and keeps the 5 s poll otherwise. A stream error triggers a full read, which sets `down` if core is gone and clears it on recovery.
  - `85ee802e` idle bytes harness (`go test -run IdleBytes ./internal/api -args -measure=125s`).
- Measure (AC2), fixture core on a free 127.0.0.1 port, wire bytes of one idle page replaying the Nest reads (18 sections + missions, inbox, modules, usage):
  - before, 5 s ETag poll: 67 185 B/min (528 GETs in 125 s)
  - after, stream + 60 s poll: 5 764 B/min (44 GETs in 125 s)
- Tests: Go 498 passed (5 new stream tests with -race), vitest 736 passed (8 new in `stream.test.ts`), typecheck clean. No failure to compare with main.
- Skipped or remaining:
  - The measure uses the fixture store, not the live 723 KB state: the live core on 8787 and the live Nest dist were left alone. Re-measure in the browser after landing.
  - AC3 is covered by vitest (down then recover) and the reconnect loop, not by a real kill of core.
  - AC1 within 2 s relies on the 1 s diff tick and the Watch paths; not timed against a live run.
  - Core diffs store versions every 1 s instead of a file watch. The interrupted `sessions` section only watches the agents dir.
  - Other screens with their own polls (ops page, conversation) still poll. The modules list is read only on a full refresh.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T22:35:40.637111+00:00 | cdx | eee6588f689044f69004d55d5206aba5 | item-378-core-push | running |  |  |

