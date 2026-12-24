## item_418_confirm_sheet_rework_compact_confirm_instead_of_the_big_side_panel - Confirm sheet rework: compact confirm instead of the big side panel
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Gate: owner
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-24 10:45:21

# AI Context
- Summary: Replace the shared confirm sheet (src/ui/Sheet.tsx, item_170) with a compact confirm sized to its content, and decide which actions need a confirm at all.
- Keywords: confirm, sheet, side panel, launch, inbox answer, fastConfirm
- Use when: changing how Nest confirms an action (launch, answer, stop, MR actions).
- Skip when: the Inbox image viewer (done in 375a3ea) or the butler chat sheet.

# Problem
- Owner, 2026-12-09: "the confirmation cards like when i launch a session or answer some questions in inbox (even though the pop up doesn't appear for all which is in itself a thing to look at because most of the time this card is a bit useless to be honest)".
- From 600px the confirm sheet is a full-height side panel that is mostly empty.
- Some actions open it and some do not (fastConfirm, item_377), with no clear rule.

# Scope
- In:
  - Inventory every Sheet caller (17 files: Desk, Inbox, Chat, Ops, Mrs, MrsReview, Projects, ProjectNow, Agenda, Reports, startItem, missionSheets, gundam variants) and what each confirm shows.
  - Rule: which actions skip the confirm (cheap, reversible: the click acts, a short line says what happened) and which keep one (danger, sends text outside, int/prod).
  - Compact confirm for the ones kept: a pop-up anchored near the button or a small centred card sized to its content, bottom sheet on phone.
  - Mock boards per option (gundam dark) as an Inbox ask before any build.
- Out:
  - Butler chat sheet, Brief sheet, AFK sheet.

# Acceptance criteria
- AC1: A table lists every confirm with keep or drop, approved by the owner.
- AC2: The owner picks a compact confirm design from mock boards.
- AC3: No confirm shows as a full-height side panel on laptop; every kept confirm fits its content.
- AC4: Dropped confirms act on click and show the outcome line; a refusal still shows its reason.

# AC Traceability
- AC1 -> inventory table in Notes. Proof: owner answer in design notes.
- AC2 -> Inbox ask with boards. Proof: owner pick.
- AC3, AC4 -> build and live walk on laptop and phone.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_083_nest_answers_every_action_at_once`
- Related: item_170 (confirm sheet), item_377 (fastConfirm), item_313 (account pick in the confirm)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Daily friction on every launch and answer.

# Notes
- `item_565_open_things_follow_their_item` makes an open sheet follow its item. Whichever lands second adapts to the other.
- Design choices go through mock boards first (Inbox ask), gundam dark.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
- Skipped by the lane-d run 2026-12-15. AC1 needs an owner-approved keep/drop table and AC2 an owner pick from mock boards. No run can make that call.
