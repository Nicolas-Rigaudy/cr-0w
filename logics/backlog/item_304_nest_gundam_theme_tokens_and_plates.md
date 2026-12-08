## item_304_nest_gundam_theme_tokens_and_plates - Gundam theme tokens and plate styling
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-08 16:50:52

# AI Context
- Summary: Ship `src/themes/gundam.css` (dark + light token blocks) and the gundam component overrides: chamfered plates, part-code tags, stencil serial, panel lines, reticle corners, grid canvas.
- Keywords: nest, gundam, theme, css, tokens, rx-78-2, chamfer, hud
- Use when: Building or adjusting the gundam look.
- Skip when: Mode engine (item_303), hero (item_305), charts (item_306).

# Problem
- The approved gundam design exists only as mockups.

# Scope
- In:
  - Token blocks for `[data-theme=gundam]` dark (default) and `[data-mode=light]`, full token set as cyber.css. Values from vault folder CR-0W/Research/nest-gundam design-notes.md and `local/state/shots/nest-gundam/{mix,states}.html`:
    - Dark: canvas #0d0d0f, panels #17171a / #202024, lines #2e2e34 / #3c3c44, ink #ecebe6 / #a3a2a9 / #6e6d75, accent mauve #b99cf2 (ink #17121f, soft #2a2336).
    - Light: canvas #e3e2dd, panels #f6f5f1 / #ecebe6, lines #cfcec8 / #b7b6b0, ink #16171c / #4f5059 / #7a7b83, header RX blue #1d3a8f, actions RX blue, tab underline and V-fin RX yellow #f5b800, alert red #c8102e. No mauve in light.
    - States (Full HUD), dark: w #8fb4ff, n #f2c230, f #ff6470, d #86d3a0, q #8a8991, s #5d5c64, t #b99cf2, o #e8a06a, b #8fb4ff. Light: w #1d3a8f, n #8a6400 (text) / #f5b800 (fills, dark ink), f #c8102e, d #2c6e45, q #7a7b83, s #b7b6b0, t #5b3fa6, o #b4520f, b #1d3a8f.
  - White accents in dark: big numbers, reticle corners, focus outlines, callout rules stay white/grey.
  - Fonts: Barlow Condensed (display, headings, tags, buttons), Barlow (body), B612 Mono (numbers and serials only). Add to index.html.
  - Shapes: chamfered panels and buttons via `--clip-pn` / `--clip-btn` with a 1px line shell; filled chamfered status tags with part codes; faint stencil serial and one panel line on hero panels; reticle corners on the ask input and the hero number; subtle 24px blueprint grid via `--bg-image`.
  - Header: V-fin logo mark colours per mode, active tab underline (mauve dark, yellow light).
- Out:
  - Coloured side stripes on rows or cards (rejected). Tracked small caps, dot-joined meta, glow, card in card.
  - Hero drawing changes (item_305), chart internals (item_306).

# Acceptance criteria
- AC1: Every Nest screen under gundam matches the boards in both modes; owner OKs Home board vs app before other screens (one screen at a time).
- AC2: sloplint on gundam.css passes, and the hallmark gates listed in Out hold (no side stripes, no glow, max 3 fonts).
- AC3: `npm run audit:scroll` passes under gundam in both modes.
- AC4: Text contrast at least 4.5:1 for body and state text in both modes (yellow text uses the ochre token in light).

# AC Traceability
- request-AC1 -> This slice. Proof: AC1, AC2.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed
- 26/11: pass 1 rejected (colour swap of cyber). Boards are a style reference; app keeps its layout. Home look approved from mockup: vault Research/nest-gundam/item304/home-proposal-{rail,header}.png, home-proposal-mock.html, home-gap-list.md. WIP uncommitted in tools/nest (gundam.css, ENGINE_THEMES, main.tsx, index.html fonts, shots/scroll-audit --themes). Next: build approved Home, add gundam to settings tests, audit:scroll both modes, contrast, then other screens one at a time.

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_072_nest_gundam_theme_with_system_light_and_dark`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: The theme itself.

# Notes
- Dependencies: item_309 (design system and approved mockups for every screen). Build from those, never from the boards directly.
- 2026-11-27 Home pass 2 (commits c6b0df7, acff14f). Home only. Other screens untouched. Awaits the owner's OK against home-proposal-mock.html.
  - Built: the gundam theme is registered (engine themes, fonts, tests). Rail plates use a 10px bottom-right chamfer with a 1px line shell. Needs rows carry part-code tags (R/Q/M/S/T/A/D + row index), with the top tag in the top colour. The heading code is Q-NN. Answer actions are solid accent and the others soft. Sub lines lose dates. Next and Running use the 44px number in reticle corners, and Running has an RX-NN watermark. Separators read as commas. Chat lines are flat with the speaker inline. The composer has accent reticle corners. The header has the mock V-fin, the RX-YY.MM serial tag (laptop only) and 17px nav. Dark state and scope chips take a solid fill.
  - Gap rows closed: rail rows 1-9 and 12, row 11 (V-fin, serial tag), row 13 and header (dark solid chips, shapes kept).
  - Still open: the phone cover Needs list (Home phone component, outside .hh) keeps boxed rows and icons. The fold inner compact card takes the rail rules but was not checked against a mockup crop.
  - Checks: npm test 420/420, tsc clean, shots checks pass, audit:scroll passes in gundam dark and light. npm run build was skipped to keep the live dist untouched. No sloplint in the repo. No glow, no side stripes, 3 fonts (Barlow, Barlow Condensed, B612 Mono).
  - Contrast measured by shots.mjs (chat sheet, gundam light): mood 5.4:1, cr text 16.4:1, you text 13.9:1, who 5.7:1, chips 9.4:1. Token pairs (computed): dark sub #8d8c94 on #17171a about 5.6:1, dim #a3a2a9 on row #202024 about 6.6:1. Light sub #5f6069 on #f6f5f1 about 6.0:1, ochre #8a6400 on #f6f5f1 about 5.0:1, tag dim #4f5059 on #ecebe6 about 7.0:1.
  - Shots: local/state/shots/nest-gundam/item304/build/ (home-{laptop,cover,inner}-gundam-{dark,light}.png). Bash cannot write the vault, so the compare page is not built yet.
- 2026-11-30 Home fixes (commit 9bdb204). Awaits the owner's OK on build/home2/compare.html before Desk.
  - Phone cover Needs uses the design system phone list row: code tag, title and sub, one 44px action, rows split by a line. Top tag takes the top colour (ink #16171c in light). Dark count and tab badges are solid. Red stays for failures.
  - Bug: the need row class `.top` collided with the header `.top` style and clamped the row to 52px. Renamed to `.lead` (Home.tsx, HomeHud.tsx, theme.css). The fold inner card no longer overlaps its sub line. Laptop Needs rows now have even heights (card 5px shorter).
  - Checks: npm test green, tsc clean, audit:scroll passes in gundam dark and light.
  - Contrast (computed, dark / light): title 15.0 / 16.4, sub 5.4 / 5.7, code tag 6.4 / 6.7, top tag 15.0 / 16.4, soft button 6.5 / 8.0, answer button 8.0 / 9.4, count badge 11.2 (dark), fail badge 6.5 (dark), tab badge 11.0 / 10.3.
  - Shots: vault nest-gundam/item304/build/home2/ (laptop shots with the chat open).

- 2026-11-30 Desk (design-system/desk). Owner approved Home and asked for Desk. Shots and compare: vault Research/nest-gundam/item304/build/desk/compare.html.
  - Markup is theme neutral. `deskTag()` (deskPanes.ts) gives a text tag and tone per unit (FAIL, PIPE, ASK or tool name, PICK, REVW, RUN, LIVE, HOLD, NEXT, DONE). `.ki` carries it as data attributes. `dl.fx` holds the detail facts and is hidden outside gundam. `Sep` is shared with HomeHud.
  - Gundam: page header D-02 with a mono summary, plates P-01 to P-04, rows with tag 52, a 460px list column, facts under the title, underline tabs, a flat transcript (no card in card), the ask well on row fill, and a phone detail with ‹ Desk and 44px actions.
  - Contrast (tag-ink on state fill, dark/light): FAIL 6.51/5.39, ASK 11.17/4.93, REVW 8.11/7.11, RUN 9.04/9.37, HOLD 5.41/5.39, DONE 10.55/5.62, sub on acc-soft 4.53/4.86. audit:scroll passes in both modes. vitest 421 passed, tsc clean.
  - Gaps vs mock: Pause and Stop stay on the chat toolbar, not the detail header. Phone keeps the launch row at the bottom. No phone detail shot.

- 2026-11-30 Inbox (design-system/inbox). Owner approved Desk, then the Inbox compare (vault Research/nest-gundam/item304/build/inbox/compare.html) went live.
  - `inboxTag()` (data/inbox.ts) gives a text tag and tone per row: PICK, APPR, ASK (or the tool name for a session prompt), REVW for a design review, DOC for a doc review, MAIL. Markup outside gundam is unchanged.
  - Gundam: page I-00 with kind chips, plates I-01 (list) to I-03, rows with tag 52, a 460px laptop list column, a reader header with nav and ⋯ menu, the flip stage with a thumb column, at most 2 buttons plus ⋯, the RECOMMENDED tag on ink in light. Phone: chips full width, a plain reader with ‹ Inbox, letter tabs, a sticky 44px foot. Fold: the reader title gets its own row above the tag and nav.
  - Checks: vitest 425 passed, tsc clean, audit:scroll passes in gundam dark and light.
  - Gaps vs mock: no hover Answer button on rows (it would be a button inside a button). No "Mark a sent mail to track it" text. Mail rows have no time in the fixture. Light header stays blue. A long phone caption scrolls under the sticky buttons. The fold layout has no mock.

- 2026-11-30 Ops (design-system/ops). Owner approved Inbox, then the Ops compare (vault Research/nest-gundam/item304/build/ops/compare.html) went live.
  - `Ops` renders `OpsG` (screens/OpsGundam.tsx) in gundam and the cyber screen otherwise. Both share `useOps`. `opsTag()`, `opsKind()` and `hhmm()` (data/ops.ts) give the text tag and tone (WAIT, LIVE, IDLE, STUCK, FAIL, DONE), ses/run and 11h00 durations.
  - Gundam laptop: head O-00 with Day/Week, day step, summary and FAILED/STUCK tags. Timeline plate O-01 has lanes grouped by project, hatched blocks (done, working, needs/stuck, failed, planned), now line, a planned group for the next routine, and an axis that steps 1/2/4 h by span. Totals plate O-03 has a Project/Kind seg. Detail plate holds the well, 3x2 facts, Open in Desk, Stop (confirm sheet), a ⋯ menu and the run report. Queue plate O-02 has a slot gauge, and Run now shows on hover.
  - Phone: stat strip, Now/Queue/Lanes/Totals tabs (Now by default while lanes are live), Now plate O-04 with the next-slot well. A lane opens as a page: ‹ Ops, 2-column facts, run report, sticky 44px buttons. Every other axis label hides.
  - Checks: vitest 432 passed, tsc clean, audit:scroll passes for ops and ops-lane in gundam dark and light. shots.mjs and scroll-audit.mjs know ops and ops-lane (/ops?run=w-shop).
  - Gaps vs mock: the first axis label is left aligned, so the first gap reads shorter. Week view keeps the cyber week grid inside the plate. The fold layout has no mock.
- 2026-11-30 MRs (design-system/mrs). Owner asked for the next screen after Ops. Compare: vault Research/nest-gundam/item304/build/mrs/compare.html.
  - `Mrs` renders `MrsG` (screens/MrsGundam.tsx) in gundam and the cyber screen otherwise. Both share `useMrs`. `mrsTag()`, `mrSub()` and `JOB_TAG` (data/mrs.ts) give the text tag and tone (REVW, FAIL, PASS, RUN, DRFT, OPEN, MRGD), the row sub line and the stage states.
  - Gundam laptop: head M-00 with a project switch and a comma summary. Plates To review M-01, Mine M-02 (Newest first toggle, branch rows with Open MR) and Merged today M-03. Detail plate: tag, Open on forge, ⋯ menu, meta line, underline tabs (Overview, Threads, Pipeline, Patterns), left-packed facts, pipeline stages, failure well, threads, two buttons and the note. Patterns tab: ledger table with HIT rows.
  - Phone: one plate with section headers and project tabs, no row picked. An MR opens as a page: ‹ MRs, Forge, tag line, tabs without Pipeline, 2-column facts, stages (names clip), sticky 44px buttons.
  - Checks: vitest 440 passed, tsc clean, audit:scroll passes for mrs in gundam dark and light. shots.mjs knows mrs-detail (/mrs?mr=239). Zoom crops of the stages and HIT tags read clearly in both modes.
  - Gaps vs mock: deploy dev reads SKIP (mock NEXT) and sonar has no duration, both from fixture data. Light HIT tags take the yellow fill with dark ink, scoped to MRs.

- 2026-11-30 Agenda (design-system/agenda). Compare: vault Research/nest-gundam/item304/build/agenda/compare.html.
  - Laptop: week stepper, Week/Day toggle, Today, comma summary. Week grid with day heads, all-day due chips, hatched past blocks, accent next block, now line, legend. Next plate with facts and prep well (DONE/TODO), Due this week with MR, FLUP, 1:1 and SPRT tags.
  - Phone: day strip with blips, one day plate with due rows and the timeline. ?meet=next opens the meeting as a page with the Prep session bar at the bottom.
  - Data: Meeting gained optional with, calendar, url and prep (fixture only, crow-today does not send them yet). dueTag and dueWhy map due rows to tags.
  - Checks: vitest 445 passed, tsc clean, audit:scroll passes for agenda and agenda-detail in gundam dark and light.
- 2026-11-30 Reports (design-system/reports). Compare: vault Research/nest-gundam/item304/build/reports/compare.html.
  - Laptop: kind filter with counts, Settled only summary, six ritual tiles (tag, this week count, last run, Generate). Settled plate with Newest first toggle, tagged rows, Copy and menu, WAIT footer to Inbox. Reader with meta, stat cards, body (retro sections tagged DONE/PROP), Copy and Open runs at the bottom.
  - Phone: list with tiles, kind tabs and one plate. ?id= opens the report as a page with the Copy bar.
  - Data: titleOf, statsOf, metaOf, dayOf and commas read display values from the report text. AFK fails are not in the data, so AFK shows 3 stat cards. Summaries keep the data's capitals.
  - Checks: vitest 453 passed, tsc clean, audit:scroll passes for reports, reports-retro and reports-detail in gundam dark and light.
- 2026-11-30 Settings (design-system/settings). Compare: vault Research/nest-gundam/item304/build/settings/compare.html.
  - Laptop: panes plate with code tags (LOOK, PAGE, MODS, GEN) and EDIT on a dirty pane. Look: three theme plates with line previews and ON, Mode and Hero segments. Pages: fixed Home, handle, number, arrows and On/Off, footer with Discard and Save.
  - Phone: pane list with chevrons; a pane opens as a page with stacked theme plates, full-width segments and a Discard/Save bar when dirty.
  - Data: the fixture crow.yaml theme follows the device theme (keptTheme). No saved time in SettingsView, so the footer reads Nothing to save instead of Saved 16:02.
  - SettingsGundam reads Settings.tsx consts at render time only (circular import).
  - Checks: vitest 456 passed, tsc clean, audit:scroll passes for settings in gundam dark and light.
- 2026-11-30 Usage (design-system/usage), last screen of the item. Compare: vault Research/nest-gundam/item304/build/usage/compare.html.
  - Laptop: Accounts plate with tick meters (5h and week free), burn and a LOW forecast tag; Readouts; 5h window plate with a readout strip and two line charts (now line, dashed projection, floor); Analysis with hatched opus bars, a reticle on today, 5h blips, day footer and By project; Session tab as a table.
  - Phone: main page with account tabs, the 5h window, meters, chart and readouts with an Analysis link; Analysis opens as a page (`?view=analysis`, or any tab/unit query) with back to Usage.
  - Gaps: no account display name in the data, so the tag shows A-01 and the account id; labels stay lowercase (no caps rule); bar values come from fixtures; phone tabs read Day, Project and so on.
  - New shot route `usage-analysis` in scripts/shots.mjs; usage phone scroll selectors also match the gundam section.
  - Checks: vitest 464 passed, tsc clean, audit:scroll passes for usage, usage-analysis and usage-session in gundam dark and light.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Review notes
- 2026-11-27 owner review of Home pass 2: laptop Home approved (dark and light). Top Needs tag follows the design system `top` tag style, red stays for failures. Dark tab badges (Ops, Inbox) take a solid fill like the header chips. Phone Home cover and fold inner: no separate mock; use the approved design-system phone list row (Inbox phone mock: tag chip, title, sub, action), no triangle icons. Next screen: Desk, from design-system/desk.
- 2026-11-27 owner: light top tag uses ink fill (#16171c, light text), not the board's red. Header stays RX blue with yellow underline on every screen; the white header in the Desk light mock is not followed.
