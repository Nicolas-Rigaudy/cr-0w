## item_471_threads_session_feeds_mr_tab - Review threads done in a repo session show in the MR threads tab
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Review threads handled in a repo session (or a mission-linked session) leave their decision table in the session chat only, so the Nest MR threads tab stays empty and the owner cannot validate with the usual Apply, push, reply and resolve flow.
- Keywords: review-threads, MR tab, threads tab, decision table, local/state/reviews, Answer threads, repo session
- Use when: changing the review-threads skill output, crow-review-run, or the Nest MR threads tab.
- Skip when: peer reviews (review tab), unless the same gap exists there.

# Problem
- The threads tab reads `local/state/reviews/<repo>-<n>.json`, written only by the Nest Answer threads run (crow-review-run, plan mode, one JSON object).
- Case 2026-12-17, MR !275 (a work repo): the owner clicked Answer threads at 15:23; the launch was refused ("the main account already runs 2 live children (max 2)", actions.jsonl). Only the .prompt.md was written. The threads were then fixed by a mission-linked repo session (commit c37ed63f) whose decision table lives in its chat. The tab stayed empty.

# Scope
- In:
  - The review-threads skill, run in any session on an MR, writes the same `<repo>-<n>.json` the run writes (schema, findings per thread, replies, fix commit), so the threads tab shows it with its usual actions.
  - When the fixes are already committed, the tab shows them as applied and offers the remaining steps only (push, reply, resolve), each on the owner's OK.
  - A refused Answer threads launch says why in Nest (account full, other session holds the checkout) and offers queue or another account, instead of leaving a prompt file and nothing else. Check first whether Nest already shows the refusal.
- Out:
  - Changing the threads tab layout.
  - The Desk PICK badge and the MR needs roll-up on linked missions (separate item).

# Acceptance criteria
- AC1: After a repo session runs review-threads on MR !N, the threads tab of !N shows its findings and decision table within one refresh.
- AC2: Findings already fixed in a commit show as applied with the commit; push, reply and resolve stay behind the owner's OK.
- AC3: A refused Answer threads launch shows its reason and a next step in Nest; no orphan prompt file is left as the only trace.
- AC4: The run path (crow-review-run) keeps working unchanged.

# AC Traceability
- AC1 -> skill writes the review JSON. Proof: replay of the !275 session output into the tab.
- AC2 -> applied state in the JSON. Proof: Nest shot of a tab with a fix commit.
- AC3 -> launch refusal surfaced. Proof: test with a full account.
- AC4 -> existing crow-review-run tests green.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (none, owner order in the hub on 2026-12-17)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Reviews unblock devs; the owner's usual validation path breaks every time a threads job runs as a session.

# Notes
- 2026-12-17: raised by the owner on MR !275. Evidence: local/state/reviews/<group>_<work-repo>-275.prompt.md with no .json; actions.jsonl review_start refused at 14:23Z.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

