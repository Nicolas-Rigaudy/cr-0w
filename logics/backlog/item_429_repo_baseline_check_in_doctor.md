## item_429_repo_baseline_check_in_doctor - Repo baseline check in crow doctor and per-repo commit format
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 85%
> Confidence: 80%
> Progress: 0%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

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
