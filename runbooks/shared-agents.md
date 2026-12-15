# Shared reviewer and verifier agents

Two Claude Code subagents live in the hub and are linked into any repo that wants them.

| Agent | Role card (agent-roles.md) | Model | Does |
|---|---|---|---|
| `cr-0w-reviewer` | Reviewer | opus | reviews a diff with the repo's review skill, the ledgers and `crow-review-check`; reports blocking / should-fix / nit and a verdict |
| `cr-0w-verifier` | Verifier | sonnet | checks acceptance criteria with shots, linters, tests or a live walk; PASS/FAIL per criterion |

Sources: archeotech-dotfiles `qml-reviewer` and `visual-verifier`, the lambda `mr-review` skill and the hub
`review` skill. Repo-specific checks stay in the repo's own review skill or agent: the shared reviewer loads
them first. Neither agent edits, commits, pushes or posts.

The reviewer model is Opus, the card's default for work MRs. For a personal self-review the session may spawn
it with `model: sonnet`.

## Link into a repo
Run from the main checkout of the hub (links point to the checkout the script runs from):

```
bin/crow-agents link <project|path>     # absolute symlinks in <repo>/.claude/agents/
bin/crow-agents status <project|path>   # linked / missing / blocked
bin/crow-agents unlink <project|path>   # removes only links into this hub
bin/crow-agents list                    # agents and models
```

Same shape as a repo linking a hub skill (`.claude/skills/mr-review -> <hub>/local/skills/<project>/mr-review`).
A real file with the same name is never replaced (`blocked`, exit 1). When git does not already ignore the
link, its path goes to the repo's `.git/info/exclude` (the common dir for a worktree), so tracked files never
change. A new session in the repo picks the agents up; a running one needs a restart.

## Use
- From a session in the repo: "use the cr-0w-reviewer agent on `git diff origin/main...HEAD`", or spawn it with
  the Agent tool (`subagent_type: cr-0w-reviewer`), passing the repo path and the range.
- Verifier: pass the criteria, the shot paths or the commands, and the golden image if any.
