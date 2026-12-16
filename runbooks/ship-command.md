# /ship and the mr skill

`/ship` is a built-in Claude Code command. It commits, pushes, opens a GitHub pull request and watches it.
Only the user can type it: an agent cannot start it. It works on GitHub only.

## When to use which

| Repo | Use |
|---|---|
| Work repo (GitLab or GitHub) | `mr` skill. Never `/ship`: it pushes, and work pushes need an explicit OK each time. |
| Personal repo on GitLab | `mr` skill. |
| Personal repo on GitHub | `/ship` once the `mr` gate has passed (see below). Until the first trial confirms the fit, the `mr` skill stays the default. |

Status: provisional. The personal GitHub row is confirmed or dropped after the first real `/ship` trial.

## What /ship does not cover

The `mr` skill does more than open the PR. Check each step before typing `/ship`:

| mr skill step | Covered by /ship | What to do |
|---|---|---|
| 1. Fill the repo PR template | Unknown, record in the trial | Give /ship the filled template as the body, or `gh pr edit` after. |
| 1. Title matches recent merged PRs and the commit convention | No validation | Agree the title first and give it to /ship. |
| 1. AI-writing tells check on title and body | No | Run it on the text before /ship. |
| 1b. Gate (`code-review` + `review` self mode) | No | Run the gate first. /ship only once it is clean. |
| 2. User OK on title and description | Typing /ship is the OK for the push and the PR | Show the text first anyway. |
| 3. Reviewer | Personal repos have none | Skip. |
| 4. Assignee `@me` | Unknown, record in the trial | If missing, `gh pr edit <n> --add-assignee @me`. |
| No AI attribution | Unknown, record in the trial | Check the commits and the PR body. Remove any trailer or "Generated with" line. |
| Commit subject `type[SCOPE]: message` | Unknown, record in the trial | Commit by hand first so /ship has nothing left to commit. |

## Trial checklist (first run)

1. Pick a personal GitHub repo with a branch ready for a PR. Its commits already follow `type[SCOPE]: message`.
2. The agent runs the `mr` gate and shows the title and body.
3. The user types `/ship` in the repo session.
4. Record on the PR:
   - commits (did /ship add one, with which subject),
   - body (template kept, AI attribution present or not),
   - assignee,
   - what the watch step does (CI status, review comments) and how it ends.
5. Write the result here: fill the "Unknown" cells, then keep, narrow or drop the personal GitHub row.
