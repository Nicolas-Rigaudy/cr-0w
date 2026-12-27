# Repo tidy

Keep every registered repo clean: default branch checked out, nothing uncommitted,
everything pushed, no leftover worktrees or merged branches.

## Daily (automatic)
The `brief` skill runs `bin/crow-tidy --apply --brief` and shows what is left under 🧹 Repos.

`--apply` only does safe moves: fetch, fast-forward the checked-out clean default branch,
remove clean worktrees whose branch is merged, delete merged branches, `git worktree prune`.
Work-scope repos are report only. `tidy: skip` in the registry excludes a repo
(the one the owner is actively working in).

## Temp folders
Crow removes only the folders it marked itself (`bin/crow_temp.py`, file `.crow-temp.json`): the `TMPDIR` of each
background run and the pytest folder of this repo's suite. It does so when a run ends, on each `crow-sweep` pass,
in `crow-tidy --apply` and when a suite starts. A folder a process still uses stays.
- `bin/crow_temp.py` reports; `bin/crow_temp.py sweep` removes.
- "no known owner, left alone": crow cannot tell who made it. Look inside, then the owner decides.
- `crow doctor` (`disk`) warns under 10% of free space or inodes.
- Never point `TMPDIR` at a folder by hand in a run: the sweep would not know it.

## By hand ("clean up the repos")
1. `bin/crow-tidy` for the full report.
2. Uncommitted files: read the diff, commit on the branch it belongs to (commit format applies).
   A checkout off its default branch with a live session in it: fast-forward the default branch
   to that branch when it is ahead and not behind, instead of switching (switching would change
   the files under the running session).
3. Open branches: merge or delete only with the owner's OK (personal: merge allowed; work: never).
   Ask in one AskUserQuestion, grouped by repo.
4. Unpushed default branch: personal repos may push, unless an open thread says the push waits
   on an owner decision. Work: explicit OK every time.
5. `bin/crow-tidy --apply` to clear what became merged.

Never: commit/merge/push in a work repo without the usual approvals, touch a dirty worktree,
delete an unmerged branch on its own.
