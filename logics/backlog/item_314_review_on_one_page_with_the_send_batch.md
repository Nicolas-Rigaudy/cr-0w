## item_314_review_on_one_page_with_the_send_batch - Review on one page with the send batch
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: The Nest Review tab shows the summary, every finding with its decision and the send batch on one scrolling page instead of four steps.
- Keywords: review, page, send, batch, mrs, nest
- Use when: building the review workflow redesign in tools/nest (MrsReview.tsx, review.ts).
- Skip when: changing how fixes are committed or pushed (item_315).

# Problem
- The Review tab splits the work into steps (summary, findings, apply, send). The owner flips between them to see what is decided and what will leave the machine.
- The redesign asked on 01/12: the whole review on one page, plus the batch.

# Scope
- In:
  - One page per MR review: verdict and summary on top, then each finding as a card beside its diff lines, with its decision buttons inline, then the send batch at the bottom.
  - The batch updates live as decisions change: each post, reply, resolve and the push, with its exact text.
  - Laptop: diff and findings side by side; jump list of findings pinned. Phone: one column, findings collapsed to one line until tapped.
  - `?step=` links keep working by scrolling to the matching section.
  - Peer, self and threads modes on the same page.
- Out:
  - Commit and push behaviour (item_315).
  - Free-form comment drafts, the "Approve the MR too" toggle (still left out of the board).

# Acceptance criteria
- AC1: One page shows summary, all findings with decisions, and the send batch; no step switch needed to finish a review.
- AC2: Changing a decision updates the batch at once and survives a reload (decide endpoint unchanged).
- AC3: `?step=findings|send|summary|apply` scrolls to the section.
- AC4: Each send still goes through the confirm sheet with the exact text and hash.
- AC5: tsc, vitest, audit:scroll pass; shots laptop and phone, dark and light, in the vault design-system/mrs/review folder.

# AC Traceability
- req_071 -> this slice. Proof: the Review tab runs a review from start to finish on one page.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed
- Design: show a mockup of the one-page layout (laptop and phone) and get the owner's OK before building (owner prefs: design choices ask first, one screen at a time).

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_071_nest_mrs_review_flow_and_visible_session_starts
- Primary task(s): (none yet)
- Follows: item_301_mrs_review_tab_build

# Priority
- Priority: High
- Rationale: Reviews rank second in the owner's priorities; the step flips slow every review.

# Notes
- Order: first of the redesign. item_315 builds on this page.
- Already live (5f70958): verdict with Approve / Wait on author, MR jump list beside the review, thread resolves batched after one push.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

