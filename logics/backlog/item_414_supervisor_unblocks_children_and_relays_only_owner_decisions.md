## item_414_supervisor_unblocks_children_and_relays_only_owner_decisions - Supervisor unblocks children and relays only owner decisions
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95%
> Confidence: 90%
> Progress: 90%
> Complexity: High
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-10 11:15:45
> Owner: crow

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: supervisor, unblocks, children, relays, only, owner, decisions
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- Children wait on the owner for answers the hub already has (2026-12-02 game art session could not commit).
- Replaces item_345.

# Scope
- In:
  - On waiting, failed or question events the supervisor reads the child (cdx conversation), fixes hub-side causes (identity, hooks, registry, worktree, accounts) and sends the next instruction with cdx send --from supervisor.
  - Questions answerable from registry, runbooks, prefs and the hand-off note are answered directly.
  - Product, design and autonomy-table decisions become one Nest Inbox item naming the child; the owner's answer is sent back to that child.
  - A child reporting done: the supervisor checks the end state and files the outcome in the open threads.
  - Every fix is logged (child, cause, action) for the Desk card.
  - Repair cap: after a second fix on the same failure, or an hour with no progress, the supervisor stops resending instructions and reproduces and fixes the cause itself, or asks the owner (nexus #4).
  - One live child per repo working tree: a second hand-off or dispatch on the same checkout gets its own worktree or waits (Jarvis declares files per mission; nexus #4).
  - An approval relayed by a child or by Butler does not count: the owner is asked again (item_333, same rule in Jarvis).
  - A child cut by a usage limit resumes on its own when its window resets, in its own cwd and conversation (Ultron card, owner pick 2026-12-09; a hub-launched session died this way on 2026-12-09).
  - A child never ends with uncommitted work on main: a done or limit event with a dirty main is reopened (commit on a branch, or ask the owner) before it is filed (Ultron card lesson, owner pick 2026-12-09).
- Out:
  - Approving push, merge, mail, Teams or int/prod.

# Acceptance criteria
- AC1: A test child blocked on a missing commit hook is unblocked with no owner message.
- AC2: A design question from a child reaches the Nest Inbox naming the child, and the pick reaches the child.
- AC3: A test child asking for a push is refused and the push request goes to the owner.
- AC4: A child's done report is checked against its end state and filed.
- AC5: A test child cut by a usage limit resumes after the reset with no owner action.
- AC6: A test child reporting done with uncommitted changes on main is not filed until main is clean.

# AC Traceability
- request-AC4 -> This backlog slice. Proof: AC1: A test child blocked on a missing commit hook is unblocked with no owner message.
- Branch: `item-414-unblock` (not on main yet; land it, do not rebuild).
- AC1: `crow-supervise repair` links the hook and tells the child to retry (b64524d; tests/test_crow_supervise.py hook repair).
- AC2: `crow-supervise ask` posts `crow ask post --child --session` (b64524d); the answer goes to the child's session (528b644; TestChildAskNamesTheChildAndAnswersIt).
- AC3: a push request is refused with exit 2 and sent to the owner (b64524d; push refusal test).
- AC4: `crow-supervise done` checks the tree and files one Open Threads line (b64524d; done filed test).
- AC5: `crow-supervise tick` resumes a limit-cut child in its cwd and conversation after the reset, run from crow-core settle (b64524d; resume tests).
- AC6: a dirty main reopens the child (exit 3) and files it once main is clean (b64524d; dirty main test).

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_013_nest_supervisor_and_butler_split`
- Architecture decision(s): (none yet)
- Request: `req_086_nest_supervisor_butler_is_the_voice_a_headless_supervisor_agent_watches_the_work`
- Primary task(s): `task_043_orchestrate_the_nest_supervisor_and_butler_split`

# Priority
- Priority: High
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-10T10:16:59.496328+00:00 | cdx | 9112eb82f8544940af3be702e31ea2b1 | item_414 supervisor unblocks children | succeeded |  |  |

