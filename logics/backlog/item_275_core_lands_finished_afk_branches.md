## item_275_core_lands_finished_afk_branches - Core lands finished autopilot runs on main
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: When an autopilot run of a personal project ends done with commits off main or off origin, the crow-core land tick rebases it on main, runs the checks, pushes tip:main and fast-forwards the local main. Landing has its own per-project flag, off by default. Any stop leaves main untouched and files a needs row with the step.
- Keywords: autopilot, land, rebase, push, main, core tick, needs row
- Use when: changing how finished autopilot runs reach main.
- Skip when: work repos (never landed).

# Problem
- Landing is a hub Claude step today (runbooks/afk-runs.md). Autopilot (item_445) starts Ready items by itself, but each finished run waits in Desk as "N commits on <branch>, not on main" until the owner or a hub session lands it.

# Today (2026-12-22, before this item)
- `tools/crow-core/internal/autopilot`: per-project flag `local/autopilot.json`, starts Ready items through `crow-runs dispatch` with label `autopilot-<ref>`. It never lands.
- `bin/crow-runs`: each finished row has a `shipping` block (`unshipped()`: branch, main, unpushed, unlanded). The Desk work view (`internal/work`, item_391) files such a run as needs with a Push offer.
- `bin/crow-check --root DIR`: the release gate (pytest, shellcheck, ruff, leak, commits, version), generic for any repo.
- `bin/crow-prepush-check`: the pre-push deny-list hook. It reads pre-push lines on stdin.

# Scope
- In: a land tick in crow-core serve, after the autopilot tick. It lands finished runs labelled `autopilot-*`, status done, not dismissed, with commits off main or off origin, of a project whose registry scope is personal and whose land flag is on. Each run is tried once. Its outcome goes to `local/state/autopilot/landings.jsonl`.
- In: a per-project flag `local/land.json`, off by default, switched by the owner with `crow-core land on|off <project>` (list with `crow-core land`). Separate from the autopilot flag.
- In: steps, git only, in the run worktree: run worktree clean, the main checkout (the worktree that has main checked out) clean, fetch origin main, base = the newer of main and origin/main (diverged stops), rebase the run branch on it (a conflict aborts the rebase), `bin/crow-check --root <worktree>`, fast-forward check, `bin/crow-prepush-check` fed the pre-push line, `git push origin <tip>:refs/heads/main` (never forced), then fast-forward the local main (`merge --ff-only` in its checkout, else a compare-and-swap `update-ref`). A rejected push fetches, rebases, checks and pushes once more.
- In: a repo with no remote lands on its local main only.
- In: the needs row. `crow-runs` adds the latest outcome to each finished row (`land`). The Desk work view shows "land stopped at <step>: <reason>" on a needs row and "landed on main as <sha>" on a landed one.
- Out: work repos (scope work): never landed, the row stays "branch ready" for the owner. Conflict resolution. A run that committed straight on main while origin moved (main is never rebased). Manual runs (labels not `autopilot-*`). The Nest toggle for the land flag (a UI pass with the autopilot pane, item_445).

# Acceptance criteria
- AC1: A done autopilot run on a personal repo with landing on ends with its commits on origin/main and the local main, and its row marked landed with the commit.
- AC2: A failing check, a rebase conflict, a dirty main checkout or a non fast-forward (diverged mains, a push rejected twice) leaves main and origin/main untouched and marks the row needs-you with the failing step.
- AC3: A work-scope repo is never landed or pushed.
- AC4: No step can open a permission prompt: the tick runs in the core process with git and the check scripts, no Claude, `GIT_TERMINAL_PROMPT=0`.
- AC5: Landing is off by default, per project, apart from autopilot. Nothing lands until the owner switches it on.

# AC Traceability
- req_067-AC1 -> AC1. req_067-AC2 -> AC2.

# Dependencies
- item_445 autopilot (run labels, core tick). item_391 shipping rows. item_233 launcher, item_250 core tick.

# Links
- Request: req_067_afk_queue_runs_itself.

# Priority
- Priority: High
- Rationale: Without it the queue needs a hub session. Owner goal is Nest only.

# Notes
- 2026-12-22 run on branch `item-275-land-stage` (on main since 2026-12-22, a4af0061): built AC1 to AC5.
  - `tools/crow-core/internal/land`: flags, steps, outcome log. Go tests on fake repos with a bare origin: land, origin moved, push race retried once, check, prepush, conflict, dirty main checkout, dirty run worktree, diverged mains, push rejected twice, work scope, local-only repo, main not checked out.
  - `tools/crow-core/land_cmd.go` (`crow-core land`, tick runner), `internal/api/land.go` (finished runs, registry), wired in `serve_cmd.go` after the autopilot kick.
  - `bin/crow-runs` adds `land` to finished rows. `internal/work` shows the step in the needs row. Tests: `tests/test_crow_runs_landings.py`, `internal/work/unshipped_test.go`.
  - Landing is OFF for every project. Next, owner: merge the branch, rebuild and restart crow-core, then `crow-core land on <project>` for each project to land.
  - Open: when local main is ahead of origin/main, the push also sends those local main commits (allowed for personal repos). A needs outcome is not retried: the owner lands by hand, or removes the run's line from the landings log to retry.
  - Runbook `runbooks/afk-runs.md` still describes the hub landing step. Update it once landing is switched on.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T09:11:24.319956+00:00 | cdx | da9c0eced11d4dbe9804ff4b118ee2a6 | item-275-land | succeeded |  |  |

