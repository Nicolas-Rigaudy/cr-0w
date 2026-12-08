## item_300_mrs_review_tab_mockup_options - MRs review tab mockup options
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-08 16:50:51

# AI Context
- Summary: Board options for the Review tab of the Nest MR detail (findings, decisions, apply, post).
- Keywords: mrs, review, tab, mockup, options
- Use when: designing the Nest review tab.
- Skip when: building it (item_301).

# Problem
- No approved board covers findings in Nest. Owner rule: show mockup options before building a UI.

# Scope
- In:
  - 2 or 3 options in tools/nest/scripts/mockups (laptop and phone) built on board C of mrs-v2: a Review tab in the MR detail with run state, finding list, the current finding (file:line, comment, proposed fix), accept/refuse/edit/chat, apply, post one action at a time.
  - Shots side by side in the vault for the owner's pick.
- Out:
  - Code view of the diff (the deck has one; Nest links to the forge line).

# Acceptance criteria
- AC1: Options rendered with real 245-like data, laptop and phone.
- AC2: Owner pick recorded in this item.

# AC Traceability
- req_071 -> this slice. Proof: its acceptance criteria.

# Decision framing
- 2026-11-26 owner round 2 answer (vault CR-0W/Drafts/mrs-review/design-notes.md): no round 2 layout as is. Keep A verdict summary (scored per area), B code beside one finding with the comment inline, C Previous/Next track, add-comment box on any line (plain or ask crow), then review-my-edits and apply-and-send. Scope widened: one MR screen for every MR and state. Next: round 3 options for that unified screen and verdict scoring.
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_071_nest_mrs_review_flow_and_visible_session_starts
- Primary task(s): (none yet)

# Priority
- Priority: Low
- Rationale: Reviews rank second in the owner's priorities; no-terminal days depend on Nest.

# Notes
- Generated locally by logics-manager.
- 2026-11-27 round 3: the unified MR screen mockup is built (`mockups/mrs-review3.html`, layouts A/B/C × 7 states, 3 verdict scorings) along with its renderer (`npm run shots:mrs-review3 -- <vault>/Drafts/mrs-review/r3`) and the compare spec `r3/compare3.json`. The shots, the compare page and the zoom check are still to do: the run could not execute node. Then comes the owner pick (AC2).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |


# Round 3 decision (2026-11-27)
- Layout A: status rail on the left with the vertical track, the work on the right.
- Verdict scoring: meters look (score1), each area keeps its finding links (F1, F2...).
- Approve stays an option on the send step, off by default.
- Not decided, build defaults: extra stages (draft, waiting, re-review) reuse the same track; areas stay Correctness, Security, Product, Tests, Design, Docs.
