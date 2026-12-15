## item_421_butler_acts_on_the_owner_s_typed_order_without_an_allow_tap - Butler acts on the owner's typed order without an Allow tap
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 100
> Confidence: 100
> Progress: 100%
> Complexity: medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: when the owner's own latest chat message orders an action, the butler runs it without a second Allow tap in Nest.
- Keywords: butler, chat, permission, Allow, approval, owner order, crow_approval, item_253
- Use when: changing which butler chat calls ask the owner in Nest.
- Skip when: changing repo session or background run permissions.

# Problem
- The owner said on 10/12: "I want butler to be able to do things when I tell you to, you shouldn't be asking me for permissions all the time."
- Today every forge write (pipeline retry, cancel or run, MR notes, approvals, API POST/PUT/PATCH/DELETE) and every command off the read list waits for an Allow tap in Nest, even right after the owner typed the order (item_253, which scoped out auto-approve). Example on 10/12: the owner said "yes, retry" and `glab ci retry` still asked for a tap.
- Read commands joined with `;` instead of `&&` also fall off the free list and wait for a tap (a read timed out after 10 min the same day).
- Owner direction (10/12): the butler must behave like a normal cr-0w session started by the owner. It even asks for an `ls`.
- Root cause: tools/crow-core/butler_cmd.go builds its own permission layer. `--setting-sources project,local` drops the user settings a normal session loads, butlerSettings allows only a short verb list (butlerReadVerbs, butlerDelegateVerbs), and anything else (a `;` join, an unlisted verb, a pipe into another tool) goes to the Nest prompt. A normal cr-0w session runs with user+project+local settings, crow-hub-guard and the commit-msg hook.
- bin/crow_approval.py already tells an owner-typed instruction from an agent message (turn_sender, instruction).

# Scope
- In:
  - Parity first: the butler launches with the same permission sources as a normal cr-0w session (user, project, local settings and the hub hooks: crow-hub-guard, crow-prompt). The curated allow list and ask list in butlerSettings go; only a prompt arises where a normal cr-0w session would prompt, and that prompt still goes to Nest.
  - The owner's newest message in the butler chat (no `from` label, not a [core · notice] turn) counts as approval for the calls that carry out that order: forge writes (retry, cancel, run, MR notes and approvals, API writes), hub-safe shell commands, crow runs retry, systemctl --user restart.
  - The read allowlist accepts `;` between read verbs like `&&`.
  - The butler prompt drops "waits on the owner" for those cases and says it acts on the owner's order.
  - Every auto-approved call is logged (actions.jsonl) and shown in the chat as run, with the command.
- Out:
  - Push, merge, mail, Teams, Jira writes and int or prod infra: these keep the explicit OK rule from CLAUDE.md (the owner's order names it, and an agent message never counts). Whether a typed "push it" in the chat replaces the tap is an owner decision to confirm before building.
  - Calls from [core · notice] turns or agent messages: they still ask.
  - Repo sessions and background runs.

# Acceptance criteria
- AC0: Any command that runs without a prompt in a normal cr-0w terminal session (ls, find, `;`-joined reads, pipes) runs without a prompt in the butler chat; a test compares the butler launch args and settings with a normal session's.
- AC1: The owner types "retry the failed job" in the chat; `glab ci retry <job>` runs with no Allow tap and the chat shows the command.
- AC2: The same call from a [core · notice] turn or an agent-labelled message still shows Allow and Deny.
- AC3: `cmd1 ; cmd2` with two read verbs runs without a tap; a write joined with `;` still follows the rules above.
- AC4: Push, merge, mail and int or prod infra behave as before (tests from item_253 and item_333 still pass).
- AC5: An auto-approved call lands in actions.jsonl with the owner message it acted on.
- AC6: Live check in Nest chat: a pipeline retry on the owner's order runs without a tap.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.
- request-AC2 -> This backlog slice. Proof: promotable backlog item.
- request-AC3 -> This backlog slice. Proof: delivery chain includes a task-ready backlog item.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Generated locally by logics-manager.
- Builds on item_253 (Allow/Deny from Nest) and item_333 (agent messages carry no approval).
- Built on branch `item-421-butler-perms` (not on main yet): AC0 in e0beb11, AC1-AC5 in 96b4ccc. Core decides on the running turn's surface (`Manager.Permission`); `bin/crow_approval.py order` names the calls an order covers; `actions.jsonl` gets a `butler_order` line. AC6 (live Nest check) is open until the branch lands and crow-core restarts.
- 2026-12-14: checked AC0-AC5 on the branch: go test (butler, api, root) and tests/test_crow_approval.py, test_crow_butler_guard.py pass (178). The supervisor's manager has no Order hook, so agent and core turns keep the tap. Fixed the stale "Still asked" line in runbooks/core-service.md. `internal/config` TestModulesMatchTheSharedFixtures fails on main too (unrelated). Merged to main, crow-core restarted. AC6 asked of the owner.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-11T10:08:08.713460+00:00 | cdx | 4faccaf6121d4c77a9016b35992b7de3 | item-421-butler-perms | succeeded |  |  |
| 2026-12-11T09:54:59.505627+00:00 | cdx | 53f6685d70084cf99cb32aa4f175762b | item-421-butler-perms | succeeded |  |  |
| 2026-12-11T09:14:55.511841+00:00 | cdx | 3e76a2996a25429589ce3475f62d6b3c | item-421-butler-perms | succeeded |  |  |

# Notes
- 2026-12-14: AC6 failed live: butler still asked for `date; python3 --version; git log`. Cause: every cdx account runs normal sessions with permission `full` (bypass); the butler ran `default` with an order-verb list, so any call outside the list asked. Fix: the butler runs `bypassPermissions` (`butler.OwnerMode`) like a normal session. Core writes whose turn runs to `<conv dir>/turn` (`CROW_BUTLER_TURN`); `crow-butler-guard` (matcher `*`) asks on core and agent turns for every non-read call. Hook asks (hub guard) still reach Nest on owner turns. The `crow_approval.py order` list is removed. Owner-turn tool calls log `butler_order` from the stream. Go and Python tests pass (199). AC6 asked again.
- 2026-12-14: AC6 passed: the owner confirmed in Nest chat that butler ran the order with no tap.
