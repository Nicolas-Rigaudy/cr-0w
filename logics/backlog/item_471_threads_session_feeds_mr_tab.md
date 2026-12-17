## item_471_threads_session_feeds_mr_tab - Review threads done in a repo session show in the MR threads tab
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 80%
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

- 2026-12-17 (run, branch item-471-threads-tab, not merged): built.
  - AC1: `bin/crow-review-run record REPO N --file <json> [--commit SHA] [--worktree W] [--branch B] [--sent]` writes the same findings file and schema as a threads run (`mode: threads`, `run.source: session`). Input is the object a threads run prints; `thread` is the T-key or the forge thread id. The review-threads skill records its table unasked (step 3), then again with `--commit` after the fix commit, and with `--sent` when it posted itself. Runbook: review-findings.md.
  - AC2: with `--commit`, findings with a fix are accepted with `apply.status: fixed` and the commit sits on `apply` (marked pushed when already on origin/<branch>). The tab lands on Send: Push, then reply and resolve, each on the owner's click. Reply-only threads stay pending for the owner's decision. `apply` refuses a session table.
  - AC3: Nest already showed the refusal, only as a passing line under the MR row (fastConfirm said line), with no next step. Now a refused launch deletes the prompt and, when the file has no findings, writes `run.state: failed` with `Not started: <reason>. Start again on another account, or once a live run ends.` The threads tab shows it with its Start again button (account pick). A file with findings is left untouched. Queueing was left out: review runs dispatch `--no-queue` and sync has no queued state.
  - AC4: tests/test_crow_review_run.py green (51), full pytest 1732 passed, vitest 860 passed. No core route added; crow-core untouched.
  - Live check to run before closing: (1) on the hub, write the !275 session's decision table as JSON (threads by forge id), run `bin/crow-review-run record <remote> 275 --file <json> --worktree <checkout> --commit c37ed63f`, refresh Nest MRs > !275 > Threads: the findings show, fixed ones as applied with the commit, Send offers Push (or resolve/reply only, since the commit is pushed). Do not click send unless the owner wants it. (2) Nest shot (gundam dark) of that tab. (3) Fill an account to max live children, click Review on an own MR with open threads: the row line shows the reason, the Threads tab shows "Not started: ..." with Start again, and no `<repo>-<n>.prompt.md` is left in local/state/reviews.
- 2026-12-17 (review fixes, same branch, not merged):
  - `record` matches every thread with an id, resolved ones too (open ones keep T1..Tn, resolved ones follow), so `--commit <sha> --sent` after the session resolved keeps its threads.
  - `record` refuses to replace a file holding the owner's decisions or a background run's findings unless `--force`. States `record` sets carry `by: session` and do not block the next record; `decide` drops the marker.
  - A refused launch deletes the bundle too. One `thread_snapshot` helper builds the thread dict. Runbook `--sent` line matches the code.
  - Driver pick: `apply` refuses session tables, so the Nest threads tab hides Edit (edited) and Ask crow (chat) on a table whose `run.source` is `session` (`fromSession` in data/review.ts, MrsReview.tsx). Accept, Refuse, Keep and Drop stay.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-17T21:26:59.150334+00:00 | cdx | 4a587aaaad484d7a81af2405fed7e013 | item-471-review-fixes | running |  |  |
| 2026-12-17T21:25:03.829014+00:00 | cdx | 1a256582c3b84ba8b11f25015dc29367 | item-471-threads-tab | succeeded |  |  |

- 2026-12-17 driver: review findings fixed (5e81eb0c), merged to main and pushed, Nest rebuilt. Stays open until the three live checks above run on the real MR.
