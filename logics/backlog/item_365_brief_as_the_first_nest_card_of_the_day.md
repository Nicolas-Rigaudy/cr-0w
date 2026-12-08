## item_365_brief_as_the_first_nest_card_of_the_day - Brief as the first Nest card of the day
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: automation
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-08 13:06:14

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: brief, first, nest, card, day
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- The owner lost the brief when moving to Nest.

# Scope
- In:
  - first open of the day shows the brief card on top (top 3, reviews waiting, runs, threads due) with links
  - prepared drafts open for edit and approve; approve goes through the existing approval flow
  - mock first, one screen at a time, Nest design system
  - the card opens with "since you were away", built from run receipts (item_384)
- Out:
  - new data sources beyond what brief already reads

# Acceptance criteria
- AC2: first open after the brief run shows the card on top, later opens do not force it
- AC3: a daily draft can be edited and approved from Nest, nothing posts without approval

# AC Traceability
- request-AC2 -> This backlog slice. Proof: AC2: first open after the brief run shows the card on top, later opens do not force it
- request-AC3 -> This backlog slice. Proof: AC3: a daily draft can be edited and approved from Nest, nothing posts without approval

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_012_daily_automation_in_nest`
- Architecture decision(s): (none yet)
- Request: `req_079_daily_automation_prepared_rituals_nest_buttons_push_watchers_evening_card`
- Primary task(s): `task_038_orchestrate_daily_automation_in_nest`

# Priority
- Priority: High
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
