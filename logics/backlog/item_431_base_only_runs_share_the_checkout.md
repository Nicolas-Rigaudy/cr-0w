## item_431_base_only_runs_share_the_checkout - Runs that only use the cr-0w checkout as a base do not block other cr-0w work
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Runs that only use the cr-0w checkout as a base do not block other cr-0w work.
- Keywords: workflow, agents, rules, roles
- Use when: Building this slice of the workflow audit.
- Skip when: Other work.

# Problem
- The weekly slides run failed with `cwd_busy` two seconds after the workflow-audit mission run took the cr-0w checkout (req_087 Case 5). The weekly writes only to the vault and `local/state/`; the busy check in `bin/crow-runs` exempts read-only review runs only. Mission plan runs take the main checkout although their brief names a worktree.

# Scope
- In:
  - A run kind declares `checkout: shared` (weekly, mgmt-weekly, brief, rollups); `cwd_busy` skips it like a review run.
  - A guard refuses a commit from a shared-checkout run.
  - Mission plan runs start in their own worktree (`<repo>.wt/<mission id>`), as the brief states.
  - The queue log keeps the refusal reason.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: A weekly run starts while a mission or build run holds the cr-0w checkout.
- AC2: A shared run that tries to commit is refused.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.
- AC1 -> `bin/crow-runs` `--shared-checkout` (kind `ritual` by default, `crow_lib.shared_checkout`) skips `cwd_busy`, and `checkout_holders` no longer counts shared or review runs as holding the checkout. Proof: `tests/test_crow_runs_mission.py::test_a_shared_checkout_run_starts_beside_a_run_holding_the_checkout`.
- AC2 -> Claude deny rules (`crow_lib.SHARED_DENY`: commit, rebase, switch, checkout, restore, stash, reset, merge, cherry-pick, worktree, push) and `CROW_SHARED_CHECKOUT=1`, which `bin/crow-precommit-check` refuses for any provider. Proof: `tests/test_crow_runs_mission.py::test_a_shared_checkout_run_is_refused_a_commit`.
- Mission worktree -> `mission.dispatchFor` sets `Worktree` for kinds with `worktree: true`; `crow-runs --worktree` creates `<repo>.wt/<id>` on `mission/<id>` from main. Proof: `TestDispatchForWritableKind`, `test_a_mission_worktree_run_starts_in_its_own_worktree`.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_088_every_agent_knows_the_cr_0w_workflow_in_every_project
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Gap found by the workflow audit (vault `CR-0W/Research/workflow-audit/Workflow audit.md`).

# Notes
- Dependencies: None.
- The queue log keeps the refusal reason since item_437 (`crow_children.fail_queued`); nothing more was needed here.
- Rituals from the timer (`bin/crow-ritual`) never went through the busy check; the flag covers runs dispatched with `crow dispatch`.
