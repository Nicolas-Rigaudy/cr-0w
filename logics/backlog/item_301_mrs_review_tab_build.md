## item_301_mrs_review_tab_build - MRs review tab build
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-01 13:23:35

# AI Context
- Summary: Build the Nest MR Review tab from the picked board on the core review endpoints.
- Keywords: mrs, review, tab, build
- Use when: after item_299 is done and item_300 has a pick.
- Skip when: unrelated Nest pages.

# Problem
- The Nest MRs page must run the review from start to finish (req_071).

# Scope
- In:
  - Review button calls the start endpoint (peer on a review, threads on an own MR with open threads, self otherwise), never a plain dispatch.
  - Review tab per the picked board; polls while running; decisions saved at once; apply; post actions one at a time behind a confirm sheet with the exact text.
  - Fixtures and vitest; headless shots laptop and phone.
- Out:
  - Posting without the confirm sheet.

# Acceptance criteria
- AC1: reviewPrompt dispatch removed; Review starts crow-review-run.
- AC2: A finished review shows its findings in the MR detail, no hub question.
- AC3: Decisions survive a reload; apply and post work one action at a time.
- AC4: tsc, vitest, shots pass.

# AC Traceability
- req_071 -> this slice. Proof: its acceptance criteria.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed
- 01/12 live (5f70958 and earlier fixes e2c1a84, ea90ad5, f74e9cd, 5144e31): peer review ends with a verdict and Approve / Wait on author, the MR leaves To review until the author pushes; MR jump list beside the review; threads mode sends resolves in the same batch after one push (one pipeline). Next: review workflow redesign (one page plus batch, fixes commit at once, push only on click), planned as item_314 then item_315.

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_071_nest_mrs_review_flow_and_visible_session_starts
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Reviews rank second in the owner's priorities; no-terminal days depend on Nest.

# Notes
- Generated locally by logics-manager.
- Built 2026-12-01 on the gundam board (src/screens/MrsReview.tsx, src/data/review.ts).
- AC1: reviewPrompt is gone; Review calls reviewStart with modeOf (peer, threads, self).
- AC2: the Review tab shows the summary, the findings beside their diff lines, and the send batch. A running review polls every 20 s.
- AC3: each decision posts to /reviews/decide at once; apply calls /reviews/apply; each action posts alone behind a confirm sheet that quotes the exact text, pinned by its hash (409 when it changed).
- AC4: tsc clean, vitest 475 passed, audit:scroll clean; shots laptop and phone, dark and light, in the vault design-system/mrs/review folder.
- `?step=findings|send|summary|apply` opens a step (links and shots).
- The fixture review lives on !242 (!245 is a draft, and drafts are not listed).
- Left out of the board: free-form comment drafts, the "Approve the MR too" toggle, the "Review my edits" sub-step, and an approve route. Area meters show only when the run gives `areas`.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
