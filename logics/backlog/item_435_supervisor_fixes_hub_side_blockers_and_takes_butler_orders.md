## item_435_supervisor_fixes_hub_side_blockers_and_takes_butler_orders - R4-VN fixes hub-side blockers itself and takes the owner's orders through Butler
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95
> Confidence: 90
> Progress: 100%
> Complexity: medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: the supervisor (R4-VN) acts on blocked runs and sessions whose cause is hub-side, and Butler can hand it an owner order.
- Keywords: supervisor, R4-VN, Butler, blocked, worktree, isolate, re-dispatch, order
- Use when: changing what the supervisor does on a blocked or failed child, or how Butler talks to it.
- Skip when: Nest visuals of the supervisor (item_416).

# Problem
- 2026-12-11: item_421 runs blocked twice. 3e76a299: the run allowlist refused `git worktree add`. 53f6685d (`--isolate`): bwrap failed (uid 0 without CAP_SETFCAP), no shell. R4-VN diagnosed both and acted on neither, though item_414 scopes worktree fixes in. Butler created the worktree and re-dispatched without `--isolate` (4faccaf6, done).
- Butler has no channel to give R4-VN an order. Owner: "you're my main chat so I can talk and you communicate to him".

# Scope
- In:
  - On a blocked or failed run whose cause is hub-side (missing worktree, sandbox start failure, busy checkout, missing allowlist entry for a hub-safe command), R4-VN fixes the cause and re-dispatches once, with the same prompt and end state; a second failure on the same cause goes to the owner through Butler.
  - Known fixes: create the run's worktree under `<repo>.wt/`; re-dispatch without `--isolate` when bwrap fails; wait for or free a busy checkout.
  - Butler gets a core tool to send R4-VN an order (owner's words plus the target child or run); R4-VN reports back in one line that Butler relays.
  - Every fix is logged for the Desk card (child, cause, action).
- Out:
  - Push, merge, mail, Teams, Jira writes, int or prod: unchanged.

# Acceptance criteria
- AC1: A test run blocked on a missing worktree is re-dispatched in a new worktree with no owner message.
- AC2: A test run whose `--isolate` sandbox fails is re-dispatched without it.
- AC3: Butler sends R4-VN "relaunch run X" and R4-VN does it; the chat shows the result line.
- AC4: The same cause failing twice reaches the owner as one Butler line, not a retry loop.

# AC Traceability
- AC1: `crow-supervise fix-run` (bin/crow_supervise.py `fix_run`) creates `<repo>.wt/<item>` and runs `crow-runs retry --cwd`; test `test_missing_worktree_is_created_and_the_run_retried`.
- AC2: bwrap / uid map / CAP_SETFCAP reports retry with `crow-runs retry --no-isolate`; test `test_sandbox_failure_retries_without_isolate`.
- AC3: Butler MCP tool `supervisor_order` → `POST /api/supervisor/order` frames the order, waits for R4-VN's turn and returns its last line; test `TestSupervisorOrderRelaysTheReply`.
- AC4: the same cause in the run's resume chain posts one `crow ask post --child <run>` (Butler announces it) and exits 75; a third call sends nothing; test `test_same_cause_twice_asks_the_owner_once`.

# Notes
- A refused `git worktree add` counts as a missing worktree. Other missing allowlist entries are not fixed automatically: `fix-run` exits 1 with no cause and R4-VN reads the report.
- Persona and `runbooks/hub-events.md` name `fix-run` for failed runs and the order format.

# Links
- Request: `req_088_every_agent_knows_the_cr_0w_workflow_in_every_project` (AC8), `req_087_see_core_decisions_quota_blockers_and_a_fuller_queue` (Case 8)
- Related: `item_414_supervisor_unblocks_children_and_relays_only_owner_decisions`, `item_415_butler_is_the_front_desk_for_the_supervisor`
