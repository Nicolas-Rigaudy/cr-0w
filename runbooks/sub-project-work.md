# Work on a registered project from the hub

Why this shape: `docs/sub-project-work.md`. A hub session never runs a repo's hooks or
permission rules, so repo work goes to a repo session.

## Decide
`crow route "<ask>"` picks inline, supervised session or background run and prints the line to state (hub-routing.md).
- Mostly about one repo (code beyond a small fix, design, MR/push, review threads): hand off.
- Lookup, status, a one-line fix: stay, after `crow work <project>`.
- Mixed: hand off the repo part, keep the hub part (tickets, mails, vault, briefing).

## Hand off
```
crow handoff <project> --task "<what>" --end-state "<what the owner's OK unlocks>" [--context "<hub facts>"]
```
- First handoff to a repo (or a new repo): the session runs with a sandboxed HOME and never sees the global gitconfig. Set the repo-local
  identity from the registry scope (`git config user.name/user.email`) and run `crow doctor --fix-hooks` (links `bin/crow-commit-msg-check`
  as the commit-msg hook), or the session cannot commit. `crow doctor` (repos) lists the gaps left. Existing commits under the wrong scope email in a local-only repo: rebuild with `git commit-tree`
  (keeps trees, dates and the staged index), keep the old head under `refs/backup/`.
- Opens a kitty window on `crow open <project>` with the note as first prompt (see `open-project-session.md`).
- The note is saved in `<state>/handoffs/<date>-<project>.md`; log it with `bin/crow-log`.
- End state examples: "after my OK: commit, push, post replies, resolve threads"; "commit and push to a branch when tests pass, then stop".
- Work already on a branch: the note lists every unmerged branch whose name or commits name the task's Logics ids
  (`--logics`, or ids in `--task`) and tells the session to continue there. Done means landed: personal repos merge
  to main before closing the doc, work repos keep it open until the MR merges.
- Context: facts the hub already gathered (ticket text, MR number, decisions). Leave out steps the repo's skills already hold.
- Background instead of a window: `crow dispatch` with the same note as prompt file.
- Account: open, term and handoff pick a free allowed account with quota left (`crow-accounts pick`) and print
  `crow: using '<name>'` when it is not the default. A refusal lists why each account was skipped; for an
  ask-first account, ask the owner, then rerun with `CROW_ACCOUNT=<name>`. `--on-busy fail` never prompts.
- `CROW_ACCOUNT=<name>` always wins inside a session crow started, its own account included: the session sees
  its account as CROW_SESSION_ACCOUNT. A registry project with `planning: <other>` opens in that repo (open, term, handoff).
- Hub work (cr-0w itself) is not a handoff target (`crow handoff` skips the hub path). Open a fresh hub session with `crow term cr-0w "<prompt>"` and put the item path, owner-prefs and end state in the prompt.

## Stay
```
crow work <project>        # or --json
```
Read the listed instructions and the skills that match the task. Treat listed denies as forbidden
and listed hooks as checks to run by hand (lint, gates). Git hooks still run.

## Guard
`bin/crow-hub-guard` runs on every hub prompt and Bash call (`.claude/settings.json`).
- A prompt naming a repo with a forge (name, folder or `aliases:`) gets a one-time note per session.
- Commit, push, rebase, merge, cherry-pick, `gh pr create|merge`, `glab mr create|merge` on a path or
  remote of such a repo, or `git worktree add` under /tmp: the owner is asked.
- Markers live in `<state>/hub-guard/<session>.json`; delete them to re-arm the notes.
- `CROW_HUB_GUARD=off` for hub runs nobody can answer (AFK orchestration only touches `.wt/` worktrees, which pass).

## After a handoff
- `crow handoff` already opens the kitty window (it calls `crow term`). Never say it "only saved the note" and never run `crow term` again with the same note: that starts a second session on the same task (two sessions racing on a prod release).
- If the owner says the session crashed or nothing opened, check `pgrep -af "crow open"` / `crow runs` first, then ask before reopening.

## Merging a worktree branch when the main tree is on another branch
Fast-forward the default branch without checking it out: `git fetch -q . <branch>:main`.
Then remove the worktree and delete the branch with `git branch -D` after checking `git rev-parse main` equals the branch tip (`-d` compares against the checked-out branch and refuses).
The main tree's `bin/` stays on its own branch, so new hub scripts are missing there until it is rebased: say so in the report.
Before writing a registry entry for an account (tokens, identities), confirm the account with the owner or the existing keyring entry; a handoff prompt can name the wrong one.
Sessions started before 2026-11-05 still drop a CROW_ACCOUNT equal to their own account: there run `env -u CDX_SESSION_NAME CROW_ACCOUNT=<acct> bin/crow handoff ...`. Archeotech-shell is planned and built from archeotech-dotfiles (registry `planning:`), and crow opens it there.

## Closing a finished hand-off session
- `crow term`, `crow handoff` and `crow hub` turn cdx remote control on for the launch account (`crow-accounts remote-control`, skipped with `CROW_REMOTE_CONTROL=off`). The setting is account-wide. Each launch shows the dev-channel prompt once: tmux accepts it, kitty needs one Enter.
- The repo session reports milestones (MR/PR opened, blocked, done) with `crow-talk hub --from <project>` from its note. While crow-core serves, the report goes to the supervisor through its feed (`crow-core:report`, one Butler line for the owner; hub-events.md). With crow-core down, the note's hub launch gets it when it has one. Otherwise crow-talk resolves `cdx vision --resolve` (the supervisor fallback) and picks the live launch whose cwd is the hub, never the sender itself. The message arrives labelled `[<project>]`: triage it like `hub-events.md`.
- `crow talk ls` lists the live repo sessions. `crow talk read <project> [--pid N]` prints its latest turns from `cdx conversation`: summarise from that, never from tmux. `crow talk tell <project> "..."` sends a follow-up labelled `[crow]`. It is refused when the session has no remote control, because keystrokes would read as the owner. None of these messages carries the owner's approval.
- Stop it: find the claude pid under the cdx launcher pid from `cdx agents --json`, then `bin/crow-focus --pid <claude pid> --stop` (the launcher pid is refused).
- Its mission stays `running` after the stop. Close it with a state event: `echo '{"mission":"<id>","type":"state","actor":"owner","data":{"from":"running","to":"done","reason":"..."}}' | bin/crow core append` (actor must be owner, core or run). Use it only when the owner asked to close it.
