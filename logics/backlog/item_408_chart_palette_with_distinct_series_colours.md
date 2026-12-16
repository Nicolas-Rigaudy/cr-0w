## item_408_chart_palette_with_distinct_series_colours - Chart palette with distinct series colours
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
- Summary: A categorical chart palette per theme with enough distinct colours, and no pattern-only series.
- Keywords: chart, palette, distinct, series, colours
- Use when: Working on req_085.
- Skip when: Motion work.

# Problem
- A categorical chart palette per theme with enough distinct colours, and no pattern-only series.

# Scope
- In:
  - Per theme, a validated series palette `--s1..--s8` (dataviz validator: distinct hue and lightness, colour-blind safe), in the theme's own look.
  - Replace `.usage --c1..--c4` with the new set; series beyond eight fold into "other".
  - Gundam: replace hatch, outline, soft and dotted stacks with solid colours; drafting detail (ticks, rules, labels) stays as the theme's chart language.
  - Legend swatch is the same mark as the series (bar = block, line = line).
- Out:
  - motion (req_036), new themes, fonts.

# Acceptance criteria
- AC1: No series in any chart is told apart by pattern alone (grep for `<pattern` in screens shows none for series).
- AC2: A chart with six accounts shows six distinct colours in every theme.
- AC3: Themes keep distinct chart languages (themes-stay-distinct).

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
- Set aside 2026-12-15 (day run): what was left needed the owner: gundam gantt bar colours and the s5/s6 repeat (owner accepted D1 as is, so AC2 holds to four series).
- Generated locally by logics-manager.
- 2026-12-09: gundam built from round D1 + E1 (theme tones, lit cells: 30% tint + 1 px outline, 12 px min cell, tick ruler). Contrast test now enforces gundam. Live as index-sfnQCjV_.js.
- Left: the gundam Projects gantt bars (`--chart-bar`) still use the hatch; s5/s6 repeat work and orange (owner accepted D1 as is, so AC2 holds only to four series).
- Owner pick 2026-12-15 (ask 20261215-154252-5d5cd7, boards in vault `CR-0W/Research/nest-colour/gantt-bars/`): keep the hatch on the gundam gantt and progress bars. A single-series bar is not told apart from other series, so AC1 holds. With D1 accepted (four series), nothing is left to build: close once the run confirms AC1 by grep and AC2 at four series.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

- 2026-12-16: AC1 confirmed: no `<pattern` in `src/screens` or `src/components`. AC2 holds at four series for gundam (D1 accepted) and six distinct for cyber and modern, dark and light. Closed.
