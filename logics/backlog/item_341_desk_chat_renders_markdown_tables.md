## item_341_desk_chat_renders_markdown_tables - Desk chat renders markdown tables
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 100%
> Confidence: 95%
> Progress: 100%
> Complexity: Low
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-02 11:02:25

# AI Context
- Summary: Reply.tsx renders GFM markdown tables in every chat (Desk session chat, butler rail, sheet, Home) instead of raw pipe lines.
- Keywords: nest, chat, reply, markdown, table, gfm, render
- Use when: changing how chat replies render markdown.
- Skip when: chat layout or input changes.

# Problem
- Owner note 2026-12-02: a hub reply with a table did not show up well in the Nest Desk chat.
- tools/nest/src/ui/Reply.tsx and partsOf in tools/nest/src/data/conversation.ts parse paragraphs, list rows, headings, code and bold only. Table rows come out as raw `| a | b |` text.

# Scope
- In:
  - partsOf: detect a header row plus `---` separator and following rows as one table part; inline spans (bold, code) in cells.
  - Reply.tsx: render the table in a scrollable wrapper (Nest mouse first, scroll), styled from each theme's tokens.
  - Unit tests for the parser (table, table next to a list, malformed table stays text).
- Out:
  - Full markdown support (links, images, nested lists).

# Acceptance criteria
- AC1: A reply with a GFM table renders as a table in the Desk chat, butler rail, sheet and Home.
- AC2: A wide table scrolls horizontally inside the message; the page never overflows, phone and laptop.
- AC3: A pipe line without a separator row stays plain text.
- AC4: tsc, vitest, audit:scroll pass; live on the tailnet.

# AC Traceability
- owner note 2026-12-02 -> this slice. Proof: a reply with a table renders in the Desk chat.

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
- Rationale: hub replies use tables often; until fixed the hub avoids them.

# Notes
- Noted 2026-12-02 in a hub session.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Outcome (2026-12-03)
- partsOf parses GFM tables (optional outer pipes, `\|`, alignment, short rows padded); a pipe line without a matching separator row stays text (AC3).
- Reply.tsx renders them in a `.tbl` scroll box, so every chat that uses Reply gets them (AC1). Styled for the session chat and the butler rail.
- Headless check with a wide fixture table: laptop 1440 and phone 368, page scrollWidth equals the viewport, table scrolls inside (AC2). vitest 540/540, tsc clean, audit:scroll no clipped content (AC4).
