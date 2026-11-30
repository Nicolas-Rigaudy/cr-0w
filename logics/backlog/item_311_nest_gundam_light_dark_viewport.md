## item_311_nest_gundam_light_dark_viewport - Dark hero viewport in gundam light mode
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 75%
> Progress: 0%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: In gundam light mode the hero (ASCII head, planets, table) sits in a dark display panel and uses the dark gundam palette; the rest of the UI stays light.
- Keywords: nest, hero, viewport, gundam, light, mode, readability
- Use when: The hero or table is hard to read in gundam light mode.
- Skip when: Changing the dark palette (approved in item_305) or the droid art.

# Problem
- ASCII glyphs are thin strokes. On the cream light canvas (#f6f5f1) the head and the table are unreadable, whatever the colours (owner, 30/11, after three light recolour passes in item_305).

# Scope
- In:
  - `[data-theme='gundam'][data-mode='light'] .hero`: dark panel background (gundam dark canvas and grid) and the dark gundam tokens (`--c-*`, `--st-*`, `--head-*`, text colours the table uses) scoped to that element. Panel frame fits the RX light UI (border, corner marks).
  - Head palette reads from the hero element, not `<html>`: `readHeadPalette(box)` in `src/hero/Hero.tsx`; same for `RailHead.tsx` if the rail head sits in a light area (check, decide with the owner).
  - The table already reads tokens from the hero box (`readPalette(box.current)` in Hero.tsx), so scoped tokens reach it.
  - Light block in `src/themes/gundam.css`: drop the `--head-*: initial` reset added by item_305 once the scoped dark tokens are in place.
- Out:
  - Dark mode (approved, shipped in item_305), modern and cyber, droid art, layout.

# Acceptance criteria
- AC1: Gundam light: head, planets and table are as readable as in gundam dark (owner OKs a light/dark screenshot pair rendered side by side).
- AC2: The panel edge looks part of the light UI, not a hole (owner picks between 2 rendered frame options).
- AC3: Mode switch in Settings repaints the hero and table within one frame, no reload.
- AC4: Gundam dark, modern and cyber unchanged; `npm run audit:scroll` clean.

# AC Traceability
- request-AC4 -> This slice. Proof: AC1, AC3.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_072_nest_gundam_theme_with_system_light_and_dark`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Gundam light mode hero is unreadable today.

# Notes
- Dependencies: item_305 (palette tokens, shipped a8d73ae).
- Owner picked the dark viewport direction on 30/11 over solid glyph cells.
- Light recolour attempts and compare page: vault CR-0W/Research/nest-gundam/item305/compare.html.
- Shots: `node scripts/shots.mjs <out> --fixtures --gl --only=home --themes=gundam:dark,gundam:light`; head crop `bin/crow-crop --sheet A B --region 1300x1300+800+250`.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

