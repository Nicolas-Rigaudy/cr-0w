## item_391_unpushed_runs_wait_on_owner - Runs with unpushed commits wait on the owner with a Push action
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 85
> Confidence: 80
> Progress: 10%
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

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-16T00:07:20.001248+00:00 | cdx | 8dacb09dc3494584b749002952829806 | item-391-unpushed-wait | running |  |  |

