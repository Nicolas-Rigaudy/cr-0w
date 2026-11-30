## item_310_nest_modern_and_cyber_themes_on_the_design_system - Modern and Cyber themes brought to the design system
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 80%
> Confidence: 75%
> Progress: 75%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Apply the item_309 design system (component set, rules 1-24, coherence pass) to the Modern and Cyber themes so all three themes share one component set and differ only in tokens and theme identity.
- Keywords: nest, design system, modern, cyber, themes, coherence, tokens, mockups
- Use when: polishing or mocking the Modern or Cyber theme, or adding theme variants to the design system.
- Skip when: building the gundam theme (item_304-306) or changing the component set itself.

# Problem
- item_309 gave the gundam theme one component set, 24 UI/UX rules and a coherence pass. Modern and Cyber still carry the older components and inconsistent shapes, actions and colours. Three themes should read as one app.

# Scope
- In:
  - Theme tokens for Modern and Cyber on the shared component set (components.html): colours, accent, plate shape, type scale within the 3-font cap.
  - Each theme keeps its own identity (Modern soft purple on dark, Cyber neon green and pink on black) and carries board-level elements, not a recolour.
  - Mockups of every screen for both themes in both modes from the nest-ds generators (a theme switch, not new generators).
  - design-system.md gains a Themes section: what tokens a theme may change and what stays fixed.
- Out:
  - Building the themes in tools/nest (follow-up items after owner OK).
  - Changing the component set or rules 1-24, unless a theme exposes a real gap (then propose it).

# Acceptance criteria
- AC1: design-system.md has a Themes section listing the tokens a theme sets and the parts every theme shares.
- AC2: Modern and Cyber tokens defined on the shared component set; component sheet rendered per theme and mode; owner OK per theme.
- AC3: Every screen mocked in Modern and Cyber, dark and light, with the same layout, actions and tag-colour rules as gundam; owner OK per theme.
- AC4: audit.mjs passes on all theme pages (hallmark gates, 4.5:1 contrast).

# AC Traceability
- request-AC1 -> This slice. Proof: AC1, AC3.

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
- Rationale: Gundam build (item_304) first; this follows once the gundam theme is live.

# Notes
- Dependencies: item_309 (done). Runs after item_304.
- Inputs: vault CR-0W/Research/nest-gundam/design-system/design-system.md (rules 1-24), design-notes.md, coherence-{laptop,phone}-dark.png; current Modern and Cyber shots from tools/nest.
- Source: cr-0w local/state/shots/nest-ds (gen_*.py, components.html, build_all.sh, audit.mjs). Add a theme parameter to the build instead of copying generators; never rerun gen_c10.py.
- Method: same as item_309. Show the component sheet per theme first, then screens; side by side with crow-compare; one OK per theme.
- Outputs go in the vault design-system/themes/<theme>/, never local/state.

- 30/11: theme layer built (nest-ds/theme.py, theme_build.sh). Picks: Modern A (Michroma + Fira Code), Cyber A (cyan + violet, Orbitron + Oxanium). Per-theme chart language after owner feedback (no Gundam chart grammar). AC1 done (Themes section). AC2 done. AC4 done (0 findings, 72 pages per theme). AC3: dark OK for both; Modern light needs a bit of work, Cyber light needs another pass for a more cyberpunk feel. Every screen: vault themes/screens/compare.html.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

