# Land stage

What core does between a finished autopilot run and main (item_529). Code: `tools/crow-core/internal/land/stage.go`.

## Steps
1. Review: one `--kind review` run in the branch's worktree. Its last message is a JSON verdict.
2. Repair: one build run, at most once per branch, after a blocking review, a rebase conflict or a red check. The repaired branch is checked again, not reviewed again.
   Commits that arrive after the review or the repair send the branch back to review, 3 reviews at most. A review that blocks after the repair ends as needs.
3. Personal project: rebase, `check` commands, push of main, fast-forward, then `land_hook`.
4. Work project: rebase on the remote main, `check` commands, MR draft in the Inbox. Nothing is pushed until the owner picks "Push the branch" in Nest. Core then pushes the drafted commit. "Open MR" in Desk opens the draft MR.

A stop leaves main untouched and files a needs row with the step and the cause. One branch per project lands at a time. The Land button in Desk still lands at once, without a review. It answers 409 while a repair run works on that branch.

## Commands
- `crow core land on <project>` / `off <project>` / `list`: the flag per project, off by default.
  Off also holds the finished runs already in the stage: no review, repair or landing starts. A run or a landing already going finishes. On resumes them.
- `crow land <branch> [--project P]`: put a branch made by hand in the stage, whatever the flag. It needs a worktree under `<repo>.wt/` and defaults to the project of the current folder.
- `crow land drop <branch> [--project P]`: take a branch made by hand out of the stage. Its review or repair run is not stopped (`crow runs stop`). A finished run leaves by its dismissal in Desk.
- `crow land status`: the branches in the stage and their state, with `held` when landing is off for the project.

## Registry keys (`local/projects.yaml`)
- `check`: a command or a list. Work projects may have none: the draft then says that no test ran.
- `land_hook`: a command or a list, run in the main checkout after a landing (rebuild, restart). A failed hook is a journal line, main stays landed. A hook that restarts core uses `bin/crow core restart`, never `systemctl restart`.

## State
- `local/state/autopilot/land-stage.json`: the branches in the stage. Finished ones leave an outcome in the land log.
- A review or repair cut by a usage limit waits for its resume, 24 hours at most.
- No free run slot, no account with quota, a busy worktree or a waiting core restart: tried again at the next tick. A refused start leaves a `waits at` line in the core journal.
- A start that crow-runs always refuses (a prompt that asks for a push, a folder outside `<repo>.wt/`) ends as needs with the reason. Any other failed start ends after 5 tries.
