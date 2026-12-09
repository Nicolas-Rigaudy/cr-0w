## req_085_nest_colour_readability - Nest colour and readability pass
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.

# AI Context
- Summary: Readability pass on Nest colours: modern contrast up, cyber calmer, charts coloured by series with no pattern-only encoding, usage charts focused on accounts in use.
- Keywords: nest, colour, readability, pass
- Use when: Changing Nest theme tokens, chart colours or usage charts.
- Skip when: Motion work (req_036) or new themes.

# Needs
- Owner (2026-12-09): modern is not contrasty enough and is hard to read.
- Cyber is too much and hard on the eyes.
- Gundam is mostly nice, but some graphs use hatched or dotted fills instead of colours, so the legend is slow to match.
- In every theme the usage graphs repeat colours, and they show series the owner does not care about (5h use per day for accounts not in use).
- Goal: readable, high-contrast, good-looking colours in all three themes, each keeping its identity (themes stay distinct).

# Context
- Tokens: `tools/nest/src/themes/{cyber,gundam,modern}.css`, rules test `themeRules.test.ts`. Tones `--c-n/w/d/f/quiet`, text `--fg/--dim/--sub`, panels `--panel` (modern is rgba .78, cyber .94).
- Contrast on the solid panel (WCAG, 2026-12-09 audit): text passes everywhere (modern fg 10.8, dim 7.2, sub 5.8). So modern's problem is low chroma pastels (Catppuccin-like), translucent panels and thin type, not raw text ratio. Cyber tones sit at 10-14:1 on near-black with glows: too much luminance and saturation.
- Charts: `.usage` has only four series colours (`--c1..--c4`, theme.css:1612; gundam maps them to tones). More than four accounts repeat colours.
- Gundam `UsageGundam.tsx:297-361` draws stack k as hatch, outline, soft solid, dotted. That is the pattern-only encoding the owner flagged.
- Dashed lines in `usageCharts.tsx` (floor, projection) are fine: they mark a reference, not a series.
- Skills: better-colors, better-accessibility, dataviz (palette validator). Toolkit: `local/runbooks/design-toolkit.md`.

# Acceptance criteria
- AC1: Modern reads clearly on the owner's laptop: stronger tones and more opaque panels, owner confirms on the live page.
- AC2: Cyber is calmer: lower glow and saturation on large areas, neon kept for signals only, owner confirms.
- AC3: No chart encodes a series by pattern alone; each series has its own colour that matches its legend at a glance.
- AC4: Usage charts show accounts in use first and fold or mute the rest.
- AC5: Each theme keeps its own identity and chart language; themeRules tests pass.

# Definition of Ready (DoR)
- [ ] Problem statement is explicit and user impact is clear.
- [ ] Scope boundaries (in/out) are explicit.
- [ ] Acceptance criteria are testable.
- [ ] Dependencies and known risks are listed.

# Companion docs
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- `tools/nest/src/themes/cyber.css`
- `tools/nest/src/themes/gundam.css`
- `tools/nest/src/themes/modern.css`
- `tools/nest/src/screens/UsageGundam.tsx`
- `tools/nest/src/screens/usageCharts.tsx`

# Backlog
- item_410 Colour mock boards per theme for owner pick (first; nothing is built before the pick)
- item_407 Contrast audit and token fixes per theme
- item_408 Chart palette with distinct series colours
- item_409 Usage charts focus on accounts in use

# Execution order
1. item_410: boards and owner pick (crow ask, one board per option).
2. item_407 and item_408 from the picked boards (408 depends on 407's tones).
3. item_409 (independent of the palette; can run beside 408).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

