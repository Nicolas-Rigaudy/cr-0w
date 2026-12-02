## item_349_nest_choice_cards_notes_multi_pick_recommended_and_other - Nest choice cards: notes, multi pick, recommended and other
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Nest choice cards for asks: description, recommended badge, multi pick, other, note per option.
- Keywords: inbox, ask, nest, owner answer
- Use when: Building the ask answer UI.
- Skip when: Images (350) or docs (351).

# Problem
- Terminal questions cap at 4 options with one short description each, no note per option and no way to say "this one, but change X".

# Scope
- In:
  - Mockups first (phone 368x812 and laptop 1440x900), in the cyber theme, shown side by side for the owner's OK.
  - Option cards with label, description, recommended badge. Single or multi pick. "Other" with free text. A note per option and a general note.
  - Answer summary before send. Answered asks move to Done today with the answer shown.
  - Also used for mirrored AskUserQuestion rows (item_193) so both look the same.
- Out:
  - Image compare (350), doc reading (351).

# Acceptance criteria
- AC1: Owner approved the mockups before the build.
- AC2: A 6-option multi-pick ask with notes is answered on 368x812 without horizontal scroll, and the asker gets every pick and note.
- AC3: The recommended option is marked and never preselected.
- AC4: audit:scroll and the Nest tests pass.

# AC Traceability
- request-AC2 -> AC2
- request-AC6 -> AC1

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Request: `req_077_sessions_ask_the_owner_through_the_nest_inbox`
- Depends on: item_348
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: owner asked 2026-12-02 to move reviews and choices into Nest soon.

# Notes
- 2026-12-02 owner picked option A (inline cards): a note field opens under each picked card, Review answer opens a confirm sheet. Mockups and notes: vault `Research/nest-inbox/item349/` (A-*.png, design-notes.md). Recommended shows as a small tag, never a highlight border.
- Planned in the hub session 2026-12-02.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-02T12:52:04.743593+00:00 | cdx | d249b2b508fa48dd953298f125814dc2 | afk-item349-mockups | succeeded |  |  |

