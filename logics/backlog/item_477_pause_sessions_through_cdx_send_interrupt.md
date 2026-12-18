## item_477_pause_sessions_through_cdx_send_interrupt - Pause any session through cdx send --interrupt
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Low
> Theme: tooling
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Pause presses Escape in a window, which fails for headless sessions. cdx send --interrupt stops a turn through the channel.
- Keywords: interrupt, pause, crow-focus, cdx send, channel, headless, deck, category robustness-security
- Use when: changing pause or stop of a live session from Nest, the deck or crow-focus.
- Skip when: killing background runs (crow runs stop).

# Problem
- `crow-focus --interrupt` presses Escape in the window holding the session. It exits 1 when no window holds it, which is always the case on the print backend. The deck pause calls it.
- cdx 0.27.6 makes `send --interrupt` stop a piloted Claude turn through the remote-control channel, with no window.

# Scope
- In:
  - S1 `crow-focus --interrupt` sends the interrupt through cdx (`send <name> --pid <pid> --interrupt`) when the session has the channel. Otherwise it keeps the keystroke path.
  - S2 Nest and deck pause use it through crow-focus.
- Out:
  - Stopping background runs (`crow runs stop` keeps SIGTERM).

# Acceptance criteria
- AC1: A headless Nest session pauses its turn from Nest and stays open.
- AC2: A session without the channel still pauses by keystroke.

# AC Traceability
- AC1 -> S1, S2. Proof: live check on a tmux session.
- AC2 -> S1. Proof: crow-focus test with --dry-run.
- request-AC2 -> this item. Proof: AC1 to AC2.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_089_adopt_tool_updates_nov_dec_2026`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Category: robustness-security
- Size: S
- Rationale: Pause fails on the session kind the owner starts most from Nest.

# Notes
- Source: vault CR-0W/Tool updates/2026-11-16 (cdx 0.27.6).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
