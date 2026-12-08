## item_355_nest_actions_close_at_once_and_run_forge_writes_in_the_background - Nest actions close at once and run forge writes in the background
> From version: 1.0.0
> Schema version: 1.0
> Status: Obsolete
> Understanding: 85
> Confidence: 80
> Progress: 0%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Sheets and batch actions close at once; forge writes (thread fix, approve, review act) run in the background with status and errors on the row.
- Keywords: nest, sheet, optimistic, background, forge, approve, review, threads, latency
- Use when: changing how a Nest action waits on its call.
- Skip when: server latency of session actions (done 2026-12-03, commit 35413ad).

# Problem
- Owner 2026-12-03: buttons feel slow and block (accept thread fixes in an MR, approve in any pop-up).
- Measured over 7 days: reviews/act median 1788 ms, reviews/start 6119 ms, POST /api/sessions 4519 ms, sessions answer 1712 ms (p90 4559 ms).
- Session actions no longer wait on a dispatch refresh (35413ad). What remains is UI: `ui/Sheet.tsx` `go(run)` holds the sheet on "Working…" until the call returns, and a batch in `MrsReview.tsx` chains sheets that each block.

# Scope
- In:
  - Sheet closes as soon as the owner confirms; the call runs in a background action queue (client side).
  - The row shows a pending state, then done or the error with a retry. A failed action never disappears silently.
  - Batch actions (send all thread fixes, approve several) queue in one go and report per row.
  - An answered prompt or ask leaves the list locally at once; the next poll confirms it.
  - Actions that must hold the screen (destructive confirms) stay blocking, listed in the code.
- Out:
  - Forge API speed. Server changes beyond what a pending state needs.

# Acceptance criteria
- AC1: Approving an MR or sending thread fixes closes the sheet in under 200 ms; the row shows pending, then done.
- AC2: A forced forge error shows on the row with a retry and the action can be redone.
- AC3: A batch of 3 thread fixes needs one confirm and no chained sheets.
- AC4: Answering a session prompt hides it at once; it does not come back on the next poll.
- AC5: Tests cover the queue (success, error, retry) and audit:scroll passes.

# AC Traceability
- request-AC -> This backlog slice. Proof: AC1.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Request: req_063_nest_pages_and_inbox_as_the_home_for_everything_that_waits.

# Priority
- Priority: High
- Rationale: Daily friction on review and approval, the owner's main actions.

# Notes
- Created 2026-12-03 from the owner's request in the hub session. Order (owner 2026-12-03): Inbox chain 348 → 350 (+356) → 351 → 352 right after item_343, before item_222.
- Withdrawn as Obsolete on 2026-12-08: Covered by item_377 and item_358 (actions close at click, background forge writes)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
