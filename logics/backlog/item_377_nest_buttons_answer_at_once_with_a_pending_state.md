## item_377_nest_buttons_answer_at_once_with_a_pending_state - Nest buttons answer at once with a pending state
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 85%
> Confidence: 75%
> Progress: 10%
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

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Tasks
- `task_040_nest_buttons_answer_at_once_with_a_pending_state`
