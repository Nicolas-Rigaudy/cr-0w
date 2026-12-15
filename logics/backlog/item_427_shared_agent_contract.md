## item_427_shared_agent_contract - Shared agent contract in a user-level CLAUDE.md per cdx profile
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85%
> Confidence: 80%
> Progress: 100%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Shared agent contract in a user-level CLAUDE.md per cdx profile.
- Keywords: workflow, agents, rules, roles
- Use when: Building this slice of the workflow audit.
- Skip when: Other work.

# Problem
- A session opened directly in a repo gets none of the hub rules: 0 of 13 repo instruction files mention crow-talk, crow-signal or the hub, and only cr-0w names owner-prefs.

# Scope
- In:
  - About 20 lines: owner-prefs path, commit rule per repo, attribution ban, crow-signal, crow-talk, landing rule, agent-message approval rule.
  - Owner q16 a: one generated user-level CLAUDE.md in each cdx profile home, loaded in every repo. A crow command regenerates it.
  - Owner q17 a: web-app and mobile-app get an untracked local file (CLAUDE.local.md or a git-excluded CLAUDE.md) stating their team commit format. Nothing committed in team repos.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: A session opened directly in any registered repo names the commit rule, the report command and the prefs file.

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
- Built 2026-12-15: `share/agent-rules.md` (template), `bin/crow-agent-rules write|check` (`crow agent-rules`), tests/test_crow_agent_rules.py. The rules go between marker lines in `<profile>/claude-home/.claude/CLAUDE.md` of every cdx profile; registry rows with `commit_format` get a git-excluded CLAUDE.local.md. Rerun `crow agent-rules write` after editing the template; `crow agent-rules check` exits 1 on drift (doctor hook: item_429).
- Dependencies: After 4.
