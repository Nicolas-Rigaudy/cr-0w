## item_391_unpushed_runs_wait_on_owner - Runs with unpushed commits wait on the owner with a Push action
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85
> Confidence: 80
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A finished run (or wrapped session) whose commits are not on its remote is not "done": it sits in Desk "needs you" as "N commits not pushed" with a Push action, and moves to done once pushed or kept local.
- Keywords: runs, unpushed, commits, push, desk, needs you, notice, work feed
- Use when: changing how finished runs are filed in the work feed, Desk actions or core notices.
- Skip when: changing the push autonomy rules themselves.

# Problem
- Run 725d5aa4 (2026-12-08) ended "done, 2 commits" with its fix only on local main. The owner read "done" as shipped and only learned later that nothing was pushed. The run report said "Not pushed" but Desk and the core notice did not.

# Scope
- In:
  - crow-runs / finished record: per run, commits made (already in `commits`) and how many of them are not on the branch's upstream (`git rev-list @{u}..<sha>` or `git branch -r --contains`). No upstream: count all as unpushed.
  - work feed (`tools/crow-core/internal/work/work.go`, finishedState): a run that ended done with unpushed commits gets state "needs", why "N commits not pushed" (branch named). Re-checked on each refresh; once the commits are on the remote it turns done.
  - Desk: on such a unit, a **Push** action (confirm sheet shows repo, branch, the commits, and other unpushed commits on that branch that would go with them, e.g. another session's commit on main) and **Keep local** (dismiss, filed done "kept local").
  - Push runs through the owner's tap only (Nest action posts to core, core runs `git push <remote> <branch>` in the run's cwd). Work-scope repos follow the autonomy table: Push allowed only on non-main branches; main shows no Push.
  - Core notice for a run ending with unpushed commits says "done, N commits not pushed: Push or Keep local in Desk".
  - Same rule for a run that committed on a worktree branch not merged into main: it is "not landed", Desk says "N commits on <branch>, not on main" (2026-12-08 audit: `inbox-board-pick`, `item-220`, `item-301-review-tab` were closed as Done while their code sat on such branches). Landing them stays with `item_275_core_lands_finished_afk_branches`.
  - Same rule for linked missions whose runs ended with unpushed commits (feed_state needs).
- Out:
  - Opening MRs/PRs. Auto-push. Sessions still open (only finished runs and wrapped sessions).

# Acceptance criteria
- AC1: A finished run with commits not on its upstream shows in Desk needs-you as "N commits not pushed" with Push and Keep local.
- AC2: After Push (or a push from elsewhere), the next refresh files it done; Keep local files it done "kept local".
- AC3: The Push confirm lists every commit the push would send, including commits from other work on the same branch.
- AC4: Work-scope repo on main: no Push action, why says the push needs an MR branch.
- AC5: The core notice for such a run names the unpushed count and the Desk action.
- AC6: Tests: Go work-feed tests for needs/done transitions; crow-runs test for the unpushed count with a temp git repo and bare remote; Nest fixture for the unit with both actions.

# AC Traceability
- AC1, AC2 -> work.go + finished record. Proof: Go tests.
- AC3, AC4 -> Nest confirm sheet + api push endpoint. Proof: Nest fixture test, api test.
- AC5 -> core notice text. Proof: notice test.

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
- Owner asked 2026-12-08 after the Desk duplicate-session fix (runs 725d5aa4, e3a92569): "it's as if nothing is done if not pushed, it should tell me somehow"; a badge was judged not enough.
- tools/crow-core/internal/api/changes.go already computes ahead/behind vs the main branch; extend or reuse for ahead of upstream.
- Run 2026-12-16, branch `item-391-unpushed-wait` (not on main yet: the hub lands it). Commits:
  - 1b01c4e1 `bin/crow-runs`: `unshipped()` puts `shipping` on each finished row (branch, main, remote, upstream, unpushed, unlanded, to_push). Counts use `git cherry`, so a rebased branch that landed counts as landed. A repo with no remote has nothing to push (cr-0w): only "not on main" applies there. The run.done event carries the counts and the desktop notice says "N commits not pushed: Push or Keep local in Desk". Test: `tests/test_crow_runs_unshipped.py` (temp repo + bare remote).
  - f8e3606e work feed: a done run with unpushed or unlanded commits is `needs` ("N commits not pushed (branch)", "N commits on <branch>, not on main"); a dismissed one is done "N commits kept local". New `push` field on the work item (remote, branch, unpushed, commits to send, allowed); allowed is false on main of a work repo, why "the push needs an MR branch". Hub notice text names the count and the Desk action. Tests: `internal/work/unshipped_test.go`, `internal/hubfeed/shipping_test.go`. Schema `work-item.schema.json` updated.
- Keep local reuses the existing dismiss (`POST /api/dispatch/{run}/dismiss`, crow-runs dismiss): no new store.
- Remaining (next run): core `POST /api/dispatch/{run}/push` (runs `git push <remote> <branch>` in the run's cwd, refused when `push.allowed` is false), Nest Desk unit with Push (confirm sheet listing `push.commits`) and Keep local, Nest fixture test (AC3, AC4 UI). Wrapped sessions are not covered yet (only finished runs).
- Tests 2026-12-16: Go `./...` all pass; pytest 1591 passed, 8 failed, the same 8 fail on main (isolation continue, launch_pick x3, run_sandbox never_push, threads daily, module_inventory /api/stream brick, nest_settings usage page).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-16T11:40:30.082941+00:00 | cdx | 8dacb09dc3494584b749002952829806 | item-391-unpushed-wait | merged |  |  |

# R1 landing 2026-12-16
- Merged to main by aeaaeb48. Left: core push endpoint, Nest Push and Keep local unit, fixture test (AC3).

# R2 landing 2026-12-16
- Merged to main by 1e8a84f2 (branch item-391-finish).
- Unpushed fix: `bin/crow-runs` counts only commits on no remote (`--not --remotes`), minus patches already on the upstream or `<remote>/main` (git cherry). A branch with no upstream whose commits reached origin through main is shipped. 25 cr-0w runs (item-457-inbox, item-400-thread-freshness...) left Desk needs. Test: `tests/test_crow_runs_unshipped.py` (3 cases, temp repo + bare remote).
- Core `POST /api/dispatch/{run}/push`: `git push <remote> <branch>` in the run's cwd; 404 unknown run, 409 no push, 403 when `push.allowed` is false (work main), 502 on push failure. LiveAction `run_push`. Test: `internal/api/push_run_test.go`. `push.scope` added to the work item.
- Nest Desk: Push (confirm sheet lists `push.commits` and names commits from other work), Keep local (dismiss), Push all on the needs pane when several personal runs wait. Push runs no longer show as Inbox prompts. Tests: `Desk.test.tsx` (AC1 to AC4, Push all), fixtures b0a7c0d1..3.
- CI fixes in the same merge: timezone-free `test_reset_epoch_forms`, `printf` instead of `echo` in the fake supervisor (dash/macOS split the JSON), `wc -l` padding on macOS.
- AC5 covered by R1 (notice text). Wrapped sessions stay out of scope.
