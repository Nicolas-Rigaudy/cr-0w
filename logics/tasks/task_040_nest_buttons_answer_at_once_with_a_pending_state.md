## task_040_nest_buttons_answer_at_once_with_a_pending_state - Nest buttons answer at once with a pending state
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: Implementation delivery
> Reminder: Update status/understanding/confidence/progress and linked request/backlog references when you edit this doc.
> Owner: cr-0w run
> Indicators reviewed: 2026-12-07 15:26:18

# AI Context
- Summary: Apply the shared useAction hook to Inbox, MRs, Projects, Ops and Desk: the page changes at the click, the button reads pending, a refusal says why inline.
- Keywords: nest, buttons, answer, once, pending, state, useAction
- Use when: checking how a Nest button answers at the click.
- Skip when: Chat, Agenda, Reports, BrickSections, RailHead (follow-up); Inbox board asks (item_381).

# Definition of Done (DoD)
- [x] The backlog scope is implemented.
- [x] Acceptance criteria are covered.
- [x] Validation passes.
- [x] Meaningful waves followed ADR 009: affected docs updated and the repo left commit-ready without automatic commits.

# Backlog
- `item_377_nest_buttons_answer_at_once_with_a_pending_state`

# Acceptance criteria
- AC1: Every audited button changes the page within 100 ms of the click (a playwright walk with a 1 s fake latency proves it).
- AC2: A pending button shows its pending label and ignores a second click.
- AC3: A refused call puts the row back and shows the message; unit tests cover apply, confirm, revert.
- AC4: A poll landing during a pending action does not undo the local patch.

# Plan
- [ ] Use `python3 -m logics_manager flow progress task task_040_nest_buttons_answer_at_once_with_a_pending_state.md --progress <n>%` during multi-wave work.
- [ ] Run `python3 -m logics_manager flow finish task task_040_nest_buttons_answer_at_once_with_a_pending_state.md` after implementation.

# Validation
- `npx tsc --noEmit -p .`: no errors.
- `npx vitest run`: 78 files, 629 tests passed.
- `npm run build`: built.
- `node scripts/action-latency-check.mjs` with `?lag=1000`: 17 checks PASS, every click under 20 ms (numbers in item_377 Notes).
- Finish workflow executed on 2026-12-07.
- Linked backlog/request close verification passed.

# Report
- Commits: f90e01f MRs, b2a2b24 Projects, dbfea04 Ops, 5e37dff Desk (Inbox and the hook were on main before).
- AC1: latency walk, every screen under 100 ms with a 1 s lag.
- AC2: walk checks `disabled` + `aria-busy` with the pending label; useAction test "ignores a second click".
- AC3: useAction tests apply/confirm/revert; Queue.test pending label and refusal line.
- AC4: useAction test "keeps the patch over a poll" and the `until` tests.
- Left: Chat, Agenda, Reports, BrickSections, RailHead, Desk mission sheets (shared with Chat); Inbox board asks in item_381.
- Finished on 2026-12-07.
- Linked backlog item(s): `item_377_nest_buttons_answer_at_once_with_a_pending_state`
- Related request(s): `req_083_nest_answers_every_action_at_once`

# Links
- Request: `req_083_nest_answers_every_action_at_once`
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
