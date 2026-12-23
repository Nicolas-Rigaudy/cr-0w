# Land stage

What core does between a finished autopilot run and main (item_529). Code: `tools/crow-core/internal/land/stage.go`.

## Steps
1. Review: one `--kind review` run in the branch's worktree. Its last message is a JSON verdict.
2. Repair: one build run, at most once per branch, after a blocking review, a rebase conflict or a red check. The repaired branch is checked again, not reviewed again.
3. Personal project: rebase, `check` commands, push of main, fast-forward, then `land_hook`.
4. Work project: rebase on the remote main, `check` commands, MR draft in the Inbox. Nothing is pushed until the owner picks "Push the branch" in Nest. Core then pushes the drafted commit. "Open MR" in Desk opens the draft MR.

A stop leaves main untouched and files a needs row with the step and the cause. One branch per project lands at a time. The Land button in Desk still lands at once, without a review.

## Commands
- `crow core land on <project>` / `off <project>` / `list`: the flag per project, off by default.
- `crow land <branch> [--project P]`: put a branch made by hand in the stage, whatever the flag. It needs a worktree and defaults to the project of the current folder.
- `crow land status`: the branches in the stage and their state.

## Registry keys (`local/projects.yaml`)
- `check`: a command or a list. Work projects may have none: the draft then says that no test ran.
- `land_hook`: a command or a list, run in the main checkout after a landing (rebuild, restart). A failed hook is a journal line, main stays landed. A hook that restarts core uses `bin/crow core restart`, never `systemctl restart`.

## State
- `local/state/autopilot/land-stage.json`: the branches in the stage. Finished ones leave an outcome in the land log.
- A review or repair cut by a usage limit waits for its resume, 24 hours at most.
- No free run slot, or a launch refused by the gate: tried again at the next tick. The core journal has a `waits at` line.
