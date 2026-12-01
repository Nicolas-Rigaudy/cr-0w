## item_312_desk_needs_you_shows_mrs_as_one_summary_line_that_opens_the_mrs_screen - Desk needs-you shows MRs as one summary line that opens the MRs screen
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: low
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-01 14:40:07

# AI Context
- Summary: MR units leave the Desk needs-you pane; one summary line counts them and opens the MRs screen.
- Keywords: desk, needs, you, shows, mrs, summary, line, opens, screen
- Use when: changing how MRs show on Desk.
- Skip when: MR actions on the MRs screen itself.

# Problem
- MRs that wait on the owner show on Desk as units under needs you. Their only action is Open MR (the forge). Review, Answer threads and Repo session live on the MRs screen, so the owner clicks a Desk MR and can do nothing.

# Scope
- In:
  - Desk needs-you pane: MR units collapse into one line, e.g. `3 MRs need you: !245 !253 review, !251 threads`.
  - Clicking the line opens /mrs; clicking a ref in it opens /mrs?mr=<ref>&tab=review (threads tab for own MRs with open threads).
  - Both themes (default and Gundam) and the phone layout.
  - Butler persona line about Desk MR units updated to match.
- Out:
  - New MR actions on Desk.
  - Home needs list (check it links the same way, change only if it shows MR units with dead actions).

# Acceptance criteria
- AC1: No MR unit row shows in the Desk needs-you pane; one summary line shows when at least one MR needs the owner, none otherwise.
- AC2: The line names each MR ref and its mode (review, threads, self-review).
- AC3: Clicking a ref opens the MRs screen on that MR, on the review or threads tab.
- AC4: Needs-you counts (Desk header, Home) still count the MRs.
- AC5: Desk tests cover the line and the links; persona.md Desk entry is updated.

# AC Traceability
- AC1 -> this item. Proof: test or screenshot.
- AC2 -> this item. Proof: test or screenshot.
- AC3 -> this item. Proof: test or screenshot.
- AC4 -> this item. Proof: test or screenshot.
- AC5 -> this item. Proof: test or screenshot.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed
- 01/12 (ef729ad): MRs that wait on others no longer show in Queued; Desk keeps only MRs that need the owner (folded line) or run a pipeline.

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Owner decision 2026-12-01: "just one line in needs you that's MR summary and jumps to MR".
- Code: rowAct in tools/nest/src/screens/Desk.tsx (kind mr), panes in data/deskPanes.ts.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
