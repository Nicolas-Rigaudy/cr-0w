# Land stage

What core does between a finished autopilot run and main (item_529). Code: `tools/crow-core/internal/land/stage.go`.

## Steps
1. Review: one `--kind review` run in the branch's worktree. Its last message is a JSON verdict.
2. Repair: one build run, at most once per branch, after a blocking review, a rebase conflict or a red check. The repaired branch is checked again, not reviewed again.
   Commits that arrive after the review or the repair send the branch back to review, 3 reviews at most. A review that blocks after the repair ends as needs.
3. Personal project: rebase, `check` commands, push of main, fast-forward, then `land_hook`.
4. Work project: rebase on the remote main, `check` commands, MR draft in the Inbox. Nothing is pushed until the owner picks "Push the branch" in Nest. Core then pushes the drafted commit. "Open MR" in Desk opens the draft MR.

A stop leaves main untouched and files a needs row with the step and the cause. One branch per project lands at a time.

The Land button in Nest needs no review. Its tap is an entry of the same stage file (`tap` in `land-stage.json`):
- It lands at once when the project is free. Else it waits for the landing under way, the repair of its branch or a core restart, then lands by itself in tap order. The row says which. "Keep on branch" takes the tap back.
- Main moved during the checks: rebase and check again, 4 tries at most.
- Uncommitted files in the main checkout block only the landing that changes the same files. The row names them, see "Dirty main checkout". A `land_hook` builds in that checkout, with the uncommitted files in it.
- A run started in the main checkout lands from the worktree where it committed (`bin/crow_run_branch.py` reads its transcript once). When that cannot be told, the row says why and has no Land.

## Runs that land by themselves
A finished run of a personal project lands with no tap (`land: auto`, the default). It takes the same steps: a review, and one repair run at most. All of these must hold, else Desk asks:
- The project has a `check`, no `land: ask`, and is not held by `crow core land off`.
- The run ended done, after the project was first seen with `land: auto`. Older branches keep asking.
- It is the last run of its branch, in a worktree of its own with nothing uncommitted or untracked.
- Its prompt and its item do not say to stay on the branch ("stay on its branch", "keep it on <its branch>", "do not land", "ask before landing", `land: ask`). "Never push, never merge" does not count: every run is told that. A prompt or item that cannot be read asks.
- It is not a mission of a plan: those keep their own path.

Unpushed commits on local main do not end it: a landing would push them too, and only the owner decides that. The run keeps its place in the stage, with its review and its repair, and goes on by itself once main is pushed (`internal/land/pushwait.go`). Desk says so on the row. When the landing had already rebased the branch on those commits, it is reviewed again. Run records do not count: commits of Executions rows alone go out with the landing.

`crow-runs` judges the run (`land_auto` in its rows, with the reason), core judges the project and the worktree (`internal/land/auto.go`).
- Waiting: the run is in Queued in Desk. "Keep on branch" stops it, also during the repair and the checks, and the branch is never landed by itself later. `crow-runs` checks every dismissed run of the ledger, so a branch kept before activation or while the project was held asks too.
- Repaired: a blocking review, a conflict or a red check starts the repair run, with no tap. Then come the checks and the landing. A tap on Land leaves the branch its repair. While the repair rebases, `crow-runs` cannot find the branch in its worktree: the run keeps its place.
- Stopped: a dirty main checkout waits first (below). A dirty worktree, or a review, conflict or check that still blocks after the repair, shows the usual ask with the step and the cause. It is not tried again.
- One row asks: the run's own, also when the repair rewrote its commits (`internal/land/rows.go`). The row of a repair run is done. It asks only when the repaired run has no row for the branch, with the step and the cause.
- Landed: a done row and a journal line name the project, the branch, the commits and the check.
- Work projects never land, whatever `land` says.

## Dirty main checkout
Uncommitted files of the main checkout that the landing also changes make it wait (item_554, `internal/land/wait.go`). It never commits, stashes or undoes them.
- It is tried again at each core tick, for 15 minutes from the first stop. The row and `crow land status` name the files and the end of the wait. No second review.
- Clean in time: it lands. Still dirty at the end: the usual ask, once. "Keep on branch" stops the wait. A core restart keeps it.
- A waiting Land tap lets the other branches of its project pass.
- `dirty_wait_minutes` in `local/land.json` sets the window, 0 asks at once.
- Files that are committed on main but not pushed make it wait for the push of main instead (above), run records apart. The 15 minutes start again after that push.
- A run started in the main checkout writes no Executions row there. Its final row goes to the worktree where it committed. Without one, the row is only in the run ledger (`crow runs`).

## Commands
- `crow core land on <project>` / `off <project>` / `list`: the flag per project, off by default. It lets `autopilot-*` runs land with a review and a repair. `list` also names the projects whose runs land by themselves.
  Off also holds the finished runs already in the stage: no review, repair or landing starts. A run or a landing already going finishes. On resumes them.
  Off holds a `land: auto` project too. After on, only runs that finish from then on land by themselves.
- `crow land <branch> [--project P]`: put a branch made by hand in the stage, whatever the flag. It needs a worktree under `<repo>.wt/` and defaults to the project of the current folder.
- `crow land drop <branch> [--project P]`: take a branch made by hand out of the stage. Its review or repair run is not stopped (`crow runs stop`). A finished run leaves by its dismissal in Desk.
- `crow land status`: the branches in the stage and their state, with `held` when landing is off for the project.

## Registry keys (`local/projects.yaml`)
- `check`: a command or a list. Work projects may have none: the draft then says that no test ran.
- `land`: `auto` or `ask`, for personal projects. Absent is `auto`, an unknown value is `ask`.
- `land_hook`: a command or a list, run in the main checkout after a landing (rebuild, restart). A failed hook is a journal line, main stays landed. A hook that restarts core uses `bin/crow core restart`, never `systemctl restart`.

## State
- `local/state/autopilot/auto-land.json`: since when each project lands by itself, and the branches kept.
- `local/state/autopilot/land-stage.json`: the branches in the stage. Finished ones leave an outcome in the land log.
- A review or repair cut by a usage limit waits for its resume, 24 hours at most.
- No free run slot, no account with quota, a busy worktree or a waiting core restart: tried again at the next tick. A refused start leaves a `waits at` line in the core journal.
- A start that crow-runs always refuses (a prompt that asks for a push, a folder outside `<repo>.wt/`) ends as needs with the reason. Any other failed start ends after 5 tries.
