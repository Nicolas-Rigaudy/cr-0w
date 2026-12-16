## item_429_repo_baseline_check_in_doctor - Repo baseline check in crow doctor and per-repo commit format
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-16 00:29:34

# AI Context
- Summary: Repo baseline check in crow doctor and per-repo commit format.
- Keywords: workflow, agents, rules, roles
- Use when: Building this slice of the workflow audit.
- Skip when: Other work.

# Problem
- The commit-msg hook is linked in 9 of 13 repos (missing: lambda, web-app, mobile-app, Nicolas-Rigaudy), linked by hand. web-app and mobile-app keep their team commit formats, and the hub hard rule has no exception.

# Scope
- In:
  - Registry key `commit_format: team` on web-app and mobile-app: `crow-commit-msg-check` skips the subject check and keeps the deny list.
  - Hub CLAUDE.md hard rule and owner-prefs name the exception.
  - Doctor check per repo: hook linked, git identity matches scope, instruction file loaded (catches a lowercase `.claude/claude.md`), contract present.
  - `crow doctor --fix-hooks` links the hook, replacing the manual step in the handoff runbook.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: Doctor lists the gaps found by the audit.
- AC2: After the fix, 13 of 13 repos have the hook, web-app and mobile-app in deny-list-only mode.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_088_every_agent_knows_the_cr_0w_workflow_in_every_project
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Gap found by the workflow audit (vault `CR-0W/Research/workflow-audit/Workflow audit.md`).

# Notes
- Dependencies: After 6.
- Branch `item-429-repo-baseline` (not on main yet): 6b6857d code and tests, c58f0d1 CLAUDE.md and runbooks.
- Built: `crow doctor` check `repos` (hook linked, git email vs scope identity, a CLAUDE.md Claude loads, profile and team contract from `crow agent-rules`); `crow doctor --fix-hooks` links the hook, never replaces another script, skips a repo with `core.hooksPath`.
- Hook: any non-empty `commit_format` in projects.yaml switches `crow-commit-msg-check` to deny list only. The key already holds the team format string on circle-web-app and circle-mobile-app, so no registry edit is needed; `commit_format: team` works too. The hook now reads the deny list and registry from the data home (`CROW_HOME`), not the engine dir.
- AC1: doctor on 2026-12-15 lists 9 of 12 repos with gaps. Hook not linked: circle-web-app, circle-mobile-app, nicolas-rigaudy-profile (lambda has it now). Lowercase `.claude/claude.md`: archeotech-dotfiles, lazytf. No CLAUDE.md: archeotech-shell, nicolas-rigaudy-profile; AGENTS.md only: obsidian-stacks, lazytf, lorenzini-track, homelab. Profile contract shows stale only when doctor runs from a worktree (the rules embed the engine path).
- Skipped (run scope): owner-prefs line for the exception (lives in the data repo `local/`, outside this worktree). Text to add under Acting: "Commit format: `type[SCOPE]: message` everywhere except repos with `commit_format` in projects.yaml (circle-web-app, circle-mobile-app), which keep their team format; the hook checks only the deny list there."
- Remains for AC2 (owner, after landing): `crow doctor --fix-hooks`, then `crow doctor` shows the hook gap gone on 13 of 13. Renaming the lowercase claude.md files and adding CLAUDE.md files are repo work, not in this item.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T19:53:59.310310+00:00 | cdx | 46b44966dbb447baa971a85b024d14f0 | item-429-repo-baseline | running |  |  |

# R1 landing 2026-12-16
- R1 check: AC2 not met. `crow doctor` reports 9 of 12 repos miss part of the baseline. Stays In progress.
- 2026-12-16 roadmap driver: `crow doctor --fix-hooks` linked the commit-msg hook in every registered repo; doctor no longer lists a repo missing it. AC2 met, closed. CLAUDE.md gaps doctor still lists are outside this item.
