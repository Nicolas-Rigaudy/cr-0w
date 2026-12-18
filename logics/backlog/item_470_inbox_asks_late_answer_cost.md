## item_470_inbox_asks_late_answer_cost - Inbox asks stay cheap when answered late
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A session that waits on an inbox ask loses its prompt cache after about an hour, so a late answer re-reads its whole context at full price. Show that cost, trim the context before it goes cold, and cut the waits.
- Keywords: inbox, asks, prompt cache, hot, cold, compact, resume cost
- Use when: changing how sessions wait on `crow ask`, the ask card in Nest, or session state on the Desk.
- Skip when: mission questions (missions already resume from files).

# Problem
- A session posts an ask and idles at its prompt. The prompt cache lives about an hour. An answer after that re-reads the full context uncached: a large session costs several dollars to wake up.
- The owner answers small asks (a prompt, a yes/no, an AskUserQuestion) fast. Those must keep the live session as is: no park, no context loss.

# Scope
- In:
  - S1 Hot/cold indicator: every waiting session and every ask card shows hot (cache warm, cheap to answer) or cold, the minutes left before it cools, and the estimated cost to resume (context tokens x uncached price). Desk rows and the ask card both carry it, in the spirit of Claude's own hot/cold session marker.
  - S2 Compact on long waits: an ask still open past a threshold (default 45 min, setting) on a session whose context is large (default over 60k tokens) gets compacted by its session before it goes cold, so a late answer re-reads the summary, not the history. Small sessions and fresh asks are never touched.
  - S3 Fewer waits: sessions ask everything they need up front (one batched ask) and keep working on what does not depend on the answer instead of idling. Written into the shared agent rules and the ask skill text.
- Out:
  - Parking a session (close it, resume a fresh one from a note) on ask. Rejected by the owner: it re-reads context too and can lose information.
  - Keep-alive pings to hold the cache warm.

# Acceptance criteria
- AC1: The Desk and the Inbox ask card show hot or cold for a waiting session, minutes until cold, and the resume cost estimate; the values match the transcript's last activity and size.
- AC2: An ask open past the threshold on a session above the size floor triggers one compaction before the hour ends; an ask under the floor or under the threshold triggers nothing. Thresholds live in settings.
- AC3: A short ask answered within minutes reaches the live session unchanged, as today.
- AC4: The agent rules and the ask guidance tell sessions to batch their questions and continue on independent work while an ask is open.

# AC Traceability
- AC1 -> S1. Proof: Nest screenshot of a hot and a cold row, cost value checked against the transcript size.
- AC2 -> S2. Proof: test with a fake clock on the threshold and size floor.
- AC3 -> S2. Proof: test that a fresh small ask is never compacted.
- AC4 -> S3. Proof: diff of share/agent-rules.md and the ask guidance.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (none, raised by the owner in the hub on 2026-12-17)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Late answers on large sessions cost real quota (the main account at 15% of its week). Fits R2b, an agent system you can trust.

# Addendum 2026-12-17: answer to a dead session
- Case: ask 20261217-130535-cc6156 (weekly slides S51). The posting session (pid 3823176, the main account) had ended before the owner answered at 15:08. Delivery went to "kept" ("No remote-control launch of the main account with launcher pid 3823176") and nothing ran. Nest showed no warning.
- S4 When an answer cannot reach its session, core starts a new session in the ask's project, seeded with the ask (title, summary, attachments), the owner's answer verbatim and the original session's transcript path, on an allowed account. With no account free, it queues the start and Nest says so on the ask card.
- AC: answering an ask whose session ended starts (or queues) a session within a minute, and the ask card shows "delivered to <new session>" or "queued: <reason>", never a silent "kept".

# Notes
- 2026-12-17 owner: parking on every ask is out; small asks answered fast stay live. Keep options 2, 3 and 4 of the hub proposal, plus a hot/cold indicator like Claude's.
- Order: S1 first (it gives the numbers S2 needs), then S2, then S3.
- 2026-12-17 run 54fd77ea, branch `mission/item-470-ask-hot-cold` (not on main yet). S1, S2, S3 built with tests; S4 not done.
- Pick (resume cost): context tokens of the last turn x model input price (bin/crow-usage price table) x cache-write multiplier (2.0 for a 1h cache, 1.25 for 5 min). A cold resume rewrites the cache, so the write price is the honest estimate. Unknown model: no cost shown.
- Pick (hot/cold source): bin/crow-runs agents[].cache, same TTL rule as bin/crow-ctx (1h when the last turn wrote 1h cache, else 5 min, CROW_CACHE_TTL_MIN overrides). Claude sessions only.
- Pick (matching an ask to its session): account + cdx launcher pid. crow-runs agents gain `launcher_pid`; inbox ask rows gain `session {account, pid}` (contract + schema).
- Pick (look): plain text in the existing sub line and route line, `<Sep />` separators, a Cache row in Desk facts. No new chip or colour. Row: `cache hot 23m · 114k · resume $0.91`, shown only for a session at its prompt (waiting or idle).
- Pick (compaction channel): keystrokes through `crow-screen keys --pid <agent pid>` (tmux pane or kitty window, the Nest Terminal path), text then Enter, 15 s bound, outside the core lock. The cdx channel is out: a channel message reaches the model as text, so `/compact` there never runs (review 2026-12-18). Text: `/compact Keep the open ask <id> (<title>) ...`. Once per session: every open ask of it is recorded on ask.json `compacted` (sent on the due ask, shared on the others, failed on all when the send fails; never retried).
- Pick (when): core serve tick (every 2 min) after the settle kicks. Due when the ask is open, older than `ask_compact.after`, its session context is at least `ask_compact.min_tokens`, the cache is still hot (unknown TTL counts as cold), the session is at its input line (idle, or waiting with cdx reason idle_prompt, and no dialog open) and its transcript has not moved for 10 minutes. Busy, cold, recent, gone, small and dialog sessions are skipped.
- Pick (settings): `local/core.yaml` `ask_compact: {after: 45m, min_tokens: 60000, off: false}`, defaults in config.Load.
- Pick (S3): one rule line in share/agent-rules.md and a "Wait less, wait cheaper" section in runbooks/ask-the-owner.md (the ask guidance). `crow agent-rules write` to spread the rule after the merge.
- Live checks left: a Nest screenshot of a hot and a cold Desk row and ask card (AC1 proof); one real long ask to confirm the typed `/compact` runs (a `compact_boundary` record in the transcript).

## Review 2026-12-17 (fix before merge)
- Blocking: `compactDue` accepts `waiting`, which crow-runs also gives a session parked on a permission prompt (bin/crow-runs ~1521). `/compact` would be typed into the dialog. Accept only `idle` (or `waiting` with no prompt and cdx reason `idle_prompt`); carry `agents[].prompt` into SessionCache; test a waiting agent with a prompt.
- Should-fix: `CompactAsks` runs `cdx send` inside `s.Locked` with no timeout (api/askcompact.go:42, mission/ask.go:151). Collect due asks under the lock, send outside with a ~15s timeout, re-lock to record.
- Should-fix: two open asks on one session can trigger a second `/compact` in a later pass (mission/askcompact.go:93). Mark every open ask of a compacted session; record the skipped one with its own state.
- Should-fix: bin/crow-runs ~1329 early exit now waits for `cache_1h`; a transcript with no cache write is scanned to the top each collect. Cap the scan and treat unset as unknown.

## Review fixes 2026-12-18
- The four findings above are fixed with tests (commit 6b716f1c). crow-runs stops looking for a cache write after 20 main-chain assistant entries; no write gives `hot`, `ttl_s`, `cold_in_s` null and Nest shows `cache ?`. `cdx send` (answers) is bounded at 15 s.
- The cr-0w-reviewer pass then found the cdx channel delivers `/compact` as text. The send moved to `crow-screen keys`, with a 10 min quiet gate and failed recorded on every ask of a failed send.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-18T09:14:05.217849+00:00 | cdx | 5ad5f9137f454d2bb38fc13fdeb68547 | item-470-review-fixes | succeeded |  |  |
| 2026-12-17T22:03:13.400109+00:00 | cdx | 54fd77ea64c4407583c30e9d6f4523cb | item-470-ask-hot-cold | succeeded |  |  |


## Closed 2026-12-18
- Merged on main in dfb08451 with the four review fixes. Live checks pending: a Nest screenshot of a hot and a cold Desk row and ask card; one real /compact typed through crow-screen.
- Open owner questions: skip a session with an unsent draft line; retry a failed send or keep no retry.
