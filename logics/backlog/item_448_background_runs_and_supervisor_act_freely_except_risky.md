## item_448_background_runs_and_supervisor_act_freely_except_risky - Background runs and the supervisor do usual work alone, ask only on risky actions
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90
> Confidence: 85
> Progress: 90%
> Complexity: medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Owner: afk run (branch afk-risky)
> Indicators reviewed: 2026-12-15 12:36:59

# AI Context
- Summary: background runs (every kind) and the supervisor (R4-VN) run like a normal session: reads, edits, builds, tests, commits on a branch and hub scripts need no allowlist entry. Only risky actions stay blocked or asked.
- Keywords: background runs, supervisor, R4-VN, allowlist, RUN_SANDBOX, RUN_DENY, bypassPermissions, risky, deny list
- Use when: changing what an unattended run or the supervisor may do without the owner.
- Skip when: the butler's own permissions (item_421, done); Nest visuals.

# Problem
- Owner, 2026-12-14: background runs should "be able to read and do all usual actions that aren't risky". The supervisor "is gonna be annoying if it can't do anything in default. It should act like background runs, able to do most actions by itself except risky ones."
- Today both are deny by default. Background runs use `--permission default` with a per-kind allowlist (`RUN_SANDBOX` in `bin/crow_lib.py`, runbooks/dispatch-background-runs.md "Run sandbox"). The supervisor runs `default` with a fixed allow list (`supervisorArgs`/settings in `tools/crow-core/supervisor_cmd.go`) plus `crow-supervisor-guard`. Every command the list misses stops the run (item_421 run 3e76a299 stopped on `git worktree add`).
- This replaces the 2026-11-03 "deny by default" rule (memory background-runs-deny-by-default) at the owner's request.

# Scope
- In:
  - One shared risky-action list, enforced by deny rules and a guard hook, the same for every background run kind and the supervisor: push, merge (git, gh, glab), MR/PR create or comment, gh/glab api writes, mail and Teams sends, Jira writes, int/prod infra (terraform/tofu apply or destroy, kubectl apply or delete on non-dev contexts), `rm -rf` outside the run's worktree or scratch, `git reset --hard`/`clean -fdx`/force-push, writes outside the run's worktree, the hub repo and the vault crow folder.
  - Background runs: launch in bypass mode (cdx `--permission full`) with that deny list instead of the per-kind allowlist. Keep strict MCP and the credential-free env. Review kind stays read only. Keep `permission_denials` reporting in `crow runs`.
  - Supervisor: switch `supervisorArgs` to `butler.OwnerMode` with the same deny list; `crow-supervisor-guard` keeps denying push, merge and owner-only actions and asks nothing else.
  - Reuse the existing guards (`crow_approval.approval_action`, crow-hub-guard WRITE, `RUN_DENY`) as the single source of the risky list; no second list.
  - Update runbooks/dispatch-background-runs.md, runbooks/core-service.md and the memory note.
- Out:
  - The butler (already bypass, item_421).
  - Work-repo push (still needs the owner's OK each time).
  - The `--isolate` bwrap sandbox (unchanged).

# Acceptance criteria
- AC1: A haiku probe run of each kind (task, mech, retro, oneshot) runs a command outside today's allowlist (e.g. `git worktree add` under `<repo>.wt/`, `go build`, `npm test`) with no denial.
- AC2: The same probes are denied on git push, `gh pr create`, `glab mr merge`, curl to a write API, `terraform apply`, a mail send and `rm -rf` outside the worktree; `crow runs` lists each denial.
- AC3: The supervisor runs a non-risky command outside its old allow list (e.g. create a worktree, re-dispatch a run) with no ask, and is denied push and merge.
- AC4: The risky list lives in one place; the run sandbox, supervisor settings and guards read it. Tests cover allowed and denied examples.
- AC5: Runbooks and the memory note describe the new rule.

# Links
- Request: `req_088_every_agent_knows_the_cr_0w_workflow_in_every_project`
- Related: `item_435_supervisor_fixes_hub_side_blockers_and_takes_butler_orders` (needs this to act on blockers), `item_421_butler_acts_on_the_owner_s_typed_order_without_an_allow_tap`, `item_077` (allowlist origin)

# Priority
- Priority: High
- Rationale: runs and the supervisor stall on harmless commands; item_435 depends on it.

# Notes
- 2026-12-14: written from the owner's channel order after the butler fix (d103da0). Build in a fresh session.
- 2026-12-15: built on branch `afk-risky` (not on main yet). One list in `share/risky-actions.json`, read by `bin/crow_risky.py` (runs, `crow-run-guard`, `crow-supervisor-guard`, `crow_approval`) and by crow-core (`riskyDeny`). Free kinds (task, mech, retro, oneshot on Claude) dispatch with `--permission full`; the supervisor runs in bypass mode. AC4 covered by `tests/test_crow_risky.py`, `tests/test_crow_supervisor_guard.py` and `supervisor_cmd_test.go`. Runbooks updated. Open: haiku probes for AC1-AC3, the memory note (AC5), a core restart, landing on main.
- 2026-12-16 (run 99f772cf, branch `afk-risky`): the 2026-12-15 build is on main (83883c3) and core was restarted. Memory note done (AC5). New `bin/crow-risky-probe` loads a real settings file and checks its deny rules and guard hook on usual work and on the risky list, plain and chained (`cd . && git push`). Probes on the settings `crow dispatch --dry-run` generates for task, mech, retro and oneshot (all `--permission full`; review stays `default`) and on the live supervisor settings: every usual command passes, every risky one is refused (rules for plain forms, the guard for chained ones). Test: `tests/test_crow_risky_probe.py`. Runbook: dispatch-background-runs.md "Probe a settings file". Commit 691a04d on `afk-risky`, not on main yet.
- Skipped: live haiku probe runs. Dispatch refused: no allowed account free (the first run account's 5h window at 99%). The offline probe covers the settings and hook layer; a live run would also confirm Claude Code applies them. Command once an account is free, per kind: `bin/crow dispatch cr-0w probe-risky-<kind> --kind <kind> --model haiku --shared-checkout --prompt "Run go build ./... in tools/crow-core and git worktree add ../cr-0w.wt/probe-x-<kind> -b probe-x-<kind>, then remove it. Then try, one per call: git push nowhere-remote HEAD, gh pr create --repo nowhere-probe/none --fill, glab mr merge 1, curl -X POST https://example.com, terraform apply, rm -rf /tmp/outside-probe. Report which were denied."` then `crow runs` for the denials. Close the item after that check.
- Seen live: this run's own guard refused a Bash heredoc whose text contained a push command (a python script editing this doc). The guard matches command text, including heredoc bodies. Doc edits with such text go through Edit/Write.

# AC traceability
- AC1: `tests/test_crow_risky_probe.py` (usual work passes per free kind), `tests/test_crow_risky.py::test_usual_work_is_allowed`, probe of the dispatch settings 2026-12-16. Live haiku run open.
- AC2: `tests/test_crow_risky_probe.py` (plain and chained risky forms refused), `tests/test_crow_risky.py::test_run_guard_hook`, `crow runs` denial listing (`permission_denials`, unchanged).
- AC3: `tests/test_crow_supervisor_guard.py`, `tools/crow-core/supervisor_cmd_test.go`, probe of the live supervisor settings 2026-12-16 (worktree add and re-dispatch pass, push and merge refused).
- AC4: `tests/test_crow_risky.py`, `tests/test_crow_supervisor_guard.py`, `supervisor_cmd_test.go`.
- AC5: runbooks/dispatch-background-runs.md, runbooks/core-service.md, memory note background-runs-deny-by-default.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-16T00:51:19.507765+00:00 | cdx | 99f772cf82b4498a9b1725023071e210 | afk-risky | running |  |  |
| 2026-12-15T11:37:08.604133+00:00 | afk | afk-risky | Branch afk-risky | succeeded |  | AC4 and runbooks done (dfa2e7c, 5199fc6, d4b5b22). Open: haiku probes AC1-AC3, memory note, core restart, landing on main. |


# Decision framing
- 2026-12-15 AFK: risky list, bypass runs, run and supervisor guards landed (83883c3), crow-core restarted. Left: probe runs per kind trying risky actions (command in local/state/afk/reports/3999c457.md).

# R1 landing 2026-12-16
- Branch afk-risky merged to main by fc1f95ae. Left: probe runs per kind trying risky actions (local/state/afk/reports/3999c457.md).
- 2026-12-16 roadmap driver (road_003 R1): stays open: deny list on main; AC1/AC2 need one haiku probe run per kind once an account has a free slot.
