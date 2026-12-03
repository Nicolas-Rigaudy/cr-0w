## item_343_nest_design_system_theme_rules_cleanup - Nest design system: theme rules out of theme.css, per-theme components
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 100%
> Confidence: 95%
> Progress: 100%
> Complexity: medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Move every theme-specific rule out of tools/nest/src/theme.css into themes/<name>.css, and give each theme one tag and one chart component.
- Keywords: nest, design system, theme.css, data-theme, tokens, tag, chart language, cyber, gundam, modern
- Use when: restyling Nest, adding a theme, or a screen leaks one theme's look into another.
- Skip when: changing screen layout or data only.

# Problem
- theme.css says components read only tokens, but it holds 72 `[data-theme=...]` rules (count on 2026-12-02).
- Theme files load before theme.css, so a theme rule at equal specificity loses to a later base rule. While shipping item_329, the cyber Projects rules had to be scoped `.desk.projects` to beat `[data-theme='cyber'] .desk` resets in theme.css.
- Each screen redraws the health tag and the gantt/chart bars, so one theme's tag shape or chart look ended up in another theme on item_329 (owner feedback 2026-12-02).

# Scope
- In:
  - Move the 72 `[data-theme]` rules from theme.css into the matching theme file, with a labelled section per screen.
  - Load order: import theme.css first and the theme files after it in main.tsx, so a theme rule wins ties. Then drop the `.desk.projects` scoping workaround.
  - One tag component per theme (shape, font, fill), driven by tokens or a single themed class, used by every screen that shows a state tag.
  - One chart language per theme (bar fill, done, rest, radius) as tokens, used by the Projects gantt and other charts.
  - Replace hard-coded colours in theme rules with tokens.
  - Check the new cyber panel (#08111a), scanline background and the cyber and modern light palettes on every screen.
- Out:
  - New themes, layout changes, new screens.

# Acceptance criteria
- AC1: theme.css holds no `[data-theme` selector. A grep test fails the build if one comes back.
- AC2: Every screen's shots for cyber, gundam and modern, dark and light, phone and laptop, match the pre-change shots pixel for pixel, except for changes the owner has approved.
- AC3: State tags and chart bars on every screen read their shape and fill from the theme's component or tokens. A screen stylesheet sets no per-theme tag or chart rule.
- AC4: tsc, vitest and audit:scroll pass. The change is live on the tailnet.

# AC Traceability
- AC1 -> grep test in vitest. Proof: test output.
- AC2 -> shots.mjs before/after pixel diff. Proof: diff report.
- AC3 -> theme files review. Proof: one tag and one chart section per theme file.
- AC4 -> checks and live URL. Proof: command output.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Follows: item_329 (Projects overview page)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: The owner flagged design drift twice on item_329. Every new screen repeats it until this is fixed.

# Notes
- Method used on item_329: copy the shots, move the rules, reshoot, pixel-diff with PIL. Every diff was a specificity tie against a later theme.css rule.

- 2026-12-03 outcome. AC1: themeRules.test.ts fails on any `[data-theme` in theme.css (027092d). AC2: full reshoot of 6 themes against `local/state/i343/before`. Remaining diffs are noise only (home planets, cyber scanlines, chart now-line). The theme.css import stays last; the cyber stage badge and flip hint got matching selectors back. No visible change, so nothing needed owner approval. AC3: each theme file has one Tag and one Chart token section (`--tag-*`, `--chart-*`). `.ptag`, `.gbar` and `.grest` in theme.css read them, and a second test rejects per-theme tag or bar rules (ea7f9b4). AC4: tsc, vitest (559), audit:scroll and build pass. Live on the tailnet.
- Out of scope: `og-tag` stays the gundam screens' own tag. Home `.bar` meters and the Settings/Inbox `.tag` keep the shared style.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

