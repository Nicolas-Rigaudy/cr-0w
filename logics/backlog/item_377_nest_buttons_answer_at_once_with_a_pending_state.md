## item_377_nest_buttons_answer_at_once_with_a_pending_state - Nest buttons answer at once with a pending state
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-07 15:26:18

# AI Context
- Summary: One shared action hook for Nest buttons: the page changes on click, the button shows pending and locks, a refusal reverts and says why.
- Keywords: nest, action, optimistic, pending, button, useAction, revert
- Use when: adding or fixing a Nest button that calls core.
- Skip when: core push (item_378), forge cache (item_379).

# Problem
- Owner 2026-12-07: buttons still look clickable after an action, pages change only after a delay.
- Each screen awaits the call, then `refresh()` of the whole feed, before anything moves. Nothing marks the row pending in between.
- MrsReview.tsx (48d21db) shows the target: local patch first, save behind in order, revert on refusal.

# Scope
- In:
  - A `useAction` hook in `src/data/`: run(patch, call, revert) with pending ids, one in flight per id, error text.
  - Audit every button that calls `actions.*`; list them in Notes with before/after behaviour.
  - Apply it to Inbox (answer, snooze, dismiss), Desk (start, stop, dispatch), Projects (start, continue), Ops, MRs.
  - The feed keeps local patches until the next snapshot confirms them (no flicker back).
- Out:
  - core push (item_378)
  - new screens or layouts

# Acceptance criteria
- AC1: Every audited button changes the page within 100 ms of the click (a playwright walk with a 1 s fake latency proves it).
- AC2: A pending button shows its pending label and ignores a second click.
- AC3: A refused call puts the row back and shows the message; unit tests cover apply, confirm, revert.
- AC4: A poll landing during a pending action does not undo the local patch.

# AC Traceability
- request-AC1 -> AC1-AC4. Proof: walk with fake latency, vitest.
- request-AC5 -> Notes. Proof: click-to-change numbers.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_083_nest_answers_every_action_at_once`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Owner pain on every screen; no dependency.

# Notes
- Planned 2026-12-07 from the owner's feedback on Nest speed.
- Hook: `tools/nest/src/data/useAction.ts` (patch at click, pending id ignores clicks, refusal reverts with the message, poll keeps the patch, `until` holds it up to 15 s).
- Every action can refuse cleanly: calls return `LiveReply.ok` or throw `ApiError` (409 refetches).
- Audit of buttons calling `actions.*` (2026-12-07):
  - Inbox: mail Done/Snooze, prompt answer/ask, Hide, card review `askAnswer`, reader send (`missionAnswer`, `askAnswer`, `decisionAnswer`). Done, except board asks (item_381).
  - Desk: `send`, `interrupt`, ritual `send`, `stopRun`/`stop`, `dispatch`, `start`, `resume`, `retryRun`, `dismissRun`, prompt `answer`/`ask`. Done (5e37dff): the sheet closes at the click, the "me" line shows at once, the detail button and form submit read pending, a refusal shows in the chat line and under the detail actions. A Tell it send shows its line at once and turns "not delivered" with Retry on a refusal, the draft back in the box.
  - Desk, left as before: mission cancel/stop sheets (`ui/missionSheets`, shared with Chat) and the mission verb send (`useAnswer`, already pending). Follow-up with Chat.
  - Ops: `missionCancel`, `routine`, `afkSkip`, `missionMove`, `missionNext`, `missionStart`; OpsGundam `stop`/`stopRun`. Done (dbfea04): pending label on the row, inline refusal line in the queue and the lane. `afkSave` already showed "Saving…" at the click.
  - MRs: `reviewStart`, `start` (threads, open, branch), `review`. Done (f90e01f). MrsReview already followed the pattern.
  - Projects: ProjectNow `start`, item Start. Done (b2a2b24).
  - Follow-up, out of this item: Chat (`send`, `missionAnswer`, `answer`, `ask`, `stop`), Agenda `start`, Reports `routine`, BrickSections `module`, RailHead `stop`, Inbox board asks (item_381).
- Latency walk (`node scripts/action-latency-check.mjs`, fixtures with `?lag=1000`, port 5199), click to page change, 2026-12-07:
  - Inbox session question Send: 14 ms. Permission Allow once: 15 ms.
  - MRs Answer threads: 6 ms, pending "Starting…". Branch Open MR: 10 ms, pending "Opening…".
  - Projects Repo session: 8 ms, pending "Opening…". Item Start: 11 ms to "Starting…", Start session 10 ms.
  - Ops mission Start now: 17 ms, pending "Starting…". Routine Pause: 11 ms.
  - Desk Pause: 11 ms, pending "Pausing…". Done: 9 ms, pending "Closing…".
- AC evidence:
  - AC1: every walk above under 100 ms with a 1 s server lag.
  - AC2: the walk checks `disabled` and `aria-busy=true` with the pending label on MRs, Projects, Ops and Desk; `useAction.test.ts` "ignores a second click on a pending id".
  - AC3: `useAction.test.ts` "applies the patch at the click", "confirms", "reverts on a refused reply", "reverts on a thrown error; a 409 refetches"; `Queue.test.tsx` covers the Ops pending label and refusal line.
  - AC4: `useAction.test.ts` "keeps the patch over a poll that lands during the call" and the two `until` tests.
- Task `task_040_nest_buttons_answer_at_once_with_a_pending_state` was finished via `logics-manager flow finish task` on 2026-12-07.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-07T19:11:51.356927+00:00 | cdx | e6cdb452e4f240878d521b50900db9bd | Nest buttons answer at once, remaining screens (item_377) | succeeded |  |  |
| 2026-12-07T14:39:28.444274+00:00 | cdx | 9645d565e29c4b45b14f4e44863c81e1 | Nest buttons answer at once, remaining screens (item_377) | failed |  | limit |

# Tasks
- `task_040_nest_buttons_answer_at_once_with_a_pending_state`
