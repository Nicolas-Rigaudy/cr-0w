## item_407_contrast_audit_and_token_fixes_per_theme - Contrast audit and token fixes per theme
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Raise modern contrast and calm cyber through theme tokens, from the picked board.
- Keywords: contrast, audit, token, fixes, per, theme
- Use when: Working on req_085.
- Skip when: Motion work.

# Problem
- Raise modern contrast and calm cyber through theme tokens, from the picked board.

# Scope
- In:
  - Modern: more saturated tones, near-opaque panels (about .92-.95), heavier text weight where thin; keep its soft look.
  - Cyber: tones down a step in luminance and saturation for fills and large areas; glows off body text; full neon kept for need/fail signals only.
  - Gundam: light touch, only where the audit finds a miss.
  - A contrast check script (fg/dim/sub/tones vs bg and panel, all themes, light and dark) added to `themeRules.test.ts` with a floor of 4.5:1 for text and 3:1 for chart marks.
- Out:
  - motion (req_036), new themes, fonts.

# Acceptance criteria
- AC1: Tokens match the picked board for each theme.
- AC2: The contrast test runs in `npm test` and passes for all themes and modes.
- AC3: Owner confirms modern and cyber on the live page.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.
- request-AC2 -> This backlog slice. Proof: promotable backlog item.
- request-AC3 -> This backlog slice. Proof: delivery chain includes a task-ready backlog item.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_085_nest_colour_readability
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Set aside 2026-12-15 (day run): AC1 needed the picked board per theme and AC3 needs the owner on the live page.
- Generated locally by logics-manager.
- Owner pick 2026-12-15 (ask 20261215-154303-3c5f86, shots in vault `CR-0W/Research/nest-colour/contrast-confirm/`): keep cyber and modern as built on 12/09. AC1 and AC3 met. Close once `npm test` confirms AC2.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-09T09:30:22.269452+00:00 | cdx | 43109c7bf67348a380c6e766a9d91452 | Colour build cyber and modern (407/408) | succeeded |  |  |

- 2026-12-16: AC2 confirmed on main. `themeRules.test.ts` "theme contrast" runs every theme in dark and light (text 4.5:1, series 3:1 on the panel), `KNOWN_SKIP` is empty, all pass. Closed.
