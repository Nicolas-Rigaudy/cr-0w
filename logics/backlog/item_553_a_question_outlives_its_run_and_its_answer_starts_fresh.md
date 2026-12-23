## item_553_a_question_outlives_its_run_and_its_answer_starts_fresh - A question outlives its run and its answer starts fresh
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 80%
> Progress: 90%
> Complexity: Medium
> Theme: agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: An ended run can leave a question in the Inbox. The answer is recorded, or starts a fresh run or session that reads only the question, the answer and the item.
- Keywords: inbox, ask, question, signal, ended run, answer, fresh session, prompt cache
- Use when: changing how a run asks the owner something, or what an Inbox answer does.
- Skip when: a live session that asks and is answered at its prompt (item_470).

# Problem
- The Inbox refuses an ask whose run has ended: nothing live can receive the answer.
- 2026-12-23: run 9e52107f asked at 22:01 whether an upstream issue could be posted, then ended. The supervisor tried to file the ask, was refused, and wrote it in Open Threads. Desk showed only Land on main. The owner never saw the question.
- Keeping a run or session alive for the answer costs a full uncached re-read of its context after about an hour.

# Scope
- In:
  - An ask that stands alone: question, options, default, project, item, and the path of any draft or report it names.
  - The open question of a run becomes such an ask when the run ends. The supervisor can also file one for an ended run.
  - The answer is recorded on the ask and on the linked item. Each option says beforehand whether it only records or starts work.
  - An option that starts work starts a fresh run or session whose prompt holds the question, the answer, the item and the named files, never the old transcript.
  - Desk shows the open question beside the landing of the same run. Neither hides the other.
- Out:
  - Closing or parking a live session that asks: item_470 rejected it, and that decision stands.
  - A second answer path: extend the one missions already use.
  - Any change to what needs the owner's OK. An answer approves only the action its question names.

# Acceptance criteria
- AC1: An ended run with an open question has one Inbox ask with its text, options, default and links. No duplicate appears when the supervisor files the same question.
- AC2: An answer that only records starts nothing, closes the ask and is written on the linked item.
- AC3: An answer that starts work launches one fresh run or session, once, even after a double tap or a core restart. Its prompt does not resume or include the old transcript.
- AC4: A run that has both an open question and commits off main shows both on Desk.
- AC5: A live session that asks and is answered behaves as before.
- AC6: Mail, posts, pushes to work repos and int or prod infra keep their own approval, whatever the answer says.
- AC7: A question that is not answered keeps its default, and nothing starts.

# Decisions
- 2026-12-23, owner: an Inbox answer may pass to a next session. Runs do not stay alive to wait for it.
- This changes the item_457 rule that run signals never appear in the Inbox, for one case only: the open question of an ended run, turned into a real ask. Other signals stay on Desk.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Related: item_457, item_470, item_336, item_499
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: a question the owner never sees blocks work in silence.

# Notes
- Written from the owner's request of 2026-12-23.
- Built on branch `item-553-question-outlives-run`, not on main yet. Usage: runbooks/ask-the-owner.md, "The question of an ended run".
- A starting answer always launches a background run. Skipped: launching a session instead. AC3 allows either.
- The dispatch gate reads the whole prompt, question included. A question that names a push, a mail or a Teams post does not start a run, even for another option: Desk shows "Answer not started" and the owner does that step by hand.
- Skipped: a live check on the running core and a browser look at the new Desk line. Both need the branch on main and a core restart.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-23T23:47:46.569345+00:00 | cdx | 8ef0263fec17475996212348aa678b54 | daily-item-553 | succeeded |  |  |

