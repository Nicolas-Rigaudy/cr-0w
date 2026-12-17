## item_340_desk_chat_input_pinned_bottom - Desk chat input pinned to the chat panel bottom
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Low
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: On the Desk, the session chat input stays pinned to the bottom of the chat panel; messages scroll above it.
- Keywords: desk, chat, input, pinned, panel, bottom, scroll
- Use when: changing the Desk chat panel layout.
- Skip when: the new-task field on the Desk list.

# Problem
- Owner note 2026-12-02: in the Desk, the chat input does not stay at the bottom of the chat panel.

# Scope
- In:
  - Desk chat panel: input docked at the panel bottom in every Nest theme, phone and laptop.
  - Message list scrolls above the input (Nest mouse first, scroll).
- Out:
  - Chat content or behaviour changes.

# Acceptance criteria
- AC1: The chat input sits at the bottom of the chat panel with a short or a long conversation, phone and laptop.
- AC2: The message list scrolls inside the panel; the input never scrolls away.
- AC3: tsc, vitest, audit:scroll pass; live on the tailnet.

# AC Traceability
- owner note 2026-12-02 -> this slice. Proof: input pinned with a short and a long chat.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (none, owner side note)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: small UX fix the owner noticed; after the Projects page.

# Notes
- Noted 2026-12-02 in a hub session.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Notes (lane c 2026-12-15)
- Skipped: not reproducible on fixtures. A headless probe (phone 368x812, laptop 1440x900, /desk/4242 and /desk, short chat and 60 extra messages) puts the chat input at the same bottom position in both cases (phone bottom 740 above the tab bar, laptop 888 of 900). The owner's report may be a live-data case (long real chat, prompt dock) or already fixed by the pinned chat work (2c7b7a1). Next probe: the live tailnet page with a long real session, the owner naming which Desk panel.

# Notes (driver 2026-12-17)
- 2026-12-17 driver: two causes. On phone the transcript pane grew with its content and the page scrolled, so the reply box left the screen (all themes). In the gundam laptop grid a short chat kept the pane at content height, so the box sat mid-panel. Fix in theme.css (phone pane bounded to the screen) and gundam.css (the transcript row takes the free height). `scripts/desk-chat-dock-check.mjs` checks every Desk unit, 3 themes, phone and laptop (51 pass).
