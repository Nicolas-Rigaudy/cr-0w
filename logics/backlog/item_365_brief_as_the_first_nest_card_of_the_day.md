## item_365_brief_as_the_first_nest_card_of_the_day - Brief as the first Nest card of the day
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: automation
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-08 15:11:42
> Owner: cr-0w

# AI Context
- Summary: crow-core GET /api/brief builds the card (today's brief ritual, the receipts since the owner last closed it, today's daily draft); Nest shows it as a sheet over Home (dossier layout: receipts and daily left, night track and brief right) and as a pin above the butler chat.
- Keywords: brief, first, nest, card, day
- Use when: changing the brief card, the away window (brief-seen.json), or how a ritual draft is saved and approved from Nest.
- Skip when: the work is the ritual timers (item_364) or the receipts writer (item_384).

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
- request-AC2 -> This backlog slice. Proof: BuildBriefCard sets `show` only for today's brief not yet closed; POST /api/brief/done writes brief-seen.json and the next GET has show false (brief_test.go); Nest opens the sheet over Home when show is true, the pin stays above the chat (brief.test.ts fixture test). Live: /api/brief serves today's brief.
- request-AC3 -> This backlog slice. Proof: PUT /api/rituals/{name} saves today's draft only, 409 once approved; POST /api/rituals/{name}/approve is the only path to posting (sets status approved, opens a hub session with the ritual's skill); Edit and Approve buttons in the sheet (brief_test.go, brief.test.ts).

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
