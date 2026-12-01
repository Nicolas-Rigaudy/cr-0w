## item_315_review_fixes_in_one_commit_pushed_only_on_click - Review fixes in one commit, pushed only on click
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
- Summary: Accepting findings on an own MR stages their fixes into one local commit; the push leaves the machine only when the owner clicks Push.
- Keywords: review, apply, commit, push, click, self, threads
- Use when: changing crow-review-run apply/actions or the Nest Apply and Push buttons.
- Skip when: only the page layout changes (item_314).

# Problem
- Today apply is a separate step, and the push sits in the send batch with the posts. The owner wants the fixes from several findings in one commit and nothing pushed until a click.

# Scope
- In:
  - One Apply button applies every accepted, edited and chat finding not yet handled, as one local commit (crow-review-run apply already makes one commit per run; a later apply amends the review commit instead of adding one while it is not pushed).
  - The page shows the local commit (sha, subject, files, apply warnings) and a "Review my edits" diff of it before any push.
  - A Push button, separate from the posts, pushes that commit after a confirm sheet with the exact command. Nothing pushes from the batch walk.
  - Replies and resolves that wait on the fix unlock after the push and go out in one batch (as 5f70958 does for threads).
  - Peer reviews: unchanged (they post, never push).
- Out:
  - Pushing to main or any branch other than the MR source branch.
  - Auto-push on approve.

# Acceptance criteria
- AC1: Several accepted findings end up in one local commit; a second apply before the push amends it, with a test in tests/test_crow_review_run.py.
- AC2: `actions` lists no push until the owner asks; the push runs only from the Push button and its confirm sheet.
- AC3: The page shows the commit and its diff before the push; apply warnings stay visible.
- AC4: After the push, waiting replies and resolves are sent as one batch.
- AC5: runbooks/review-findings.md updated; pytest, tsc, vitest pass; shots laptop and phone.

# AC Traceability
- req_071 -> this slice. Proof: fixes committed at once, push only on click.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_071_nest_mrs_review_flow_and_visible_session_starts
- Primary task(s): (none yet)
- Depends on: item_314_review_on_one_page_with_the_send_batch

# Priority
- Priority: High
- Rationale: Reviews rank second; the owner pushes work code only on an explicit OK.

# Notes
- Order: after item_314.
- Push on a work repo still needs the owner's explicit OK each time: the click is that OK, scoped to the one commit shown.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

