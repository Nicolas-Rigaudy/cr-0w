## item_428_shared_reviewer_and_verifier_agents - Shared reviewer and verifier agents
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-16 00:29:35

# AI Context
- Summary: Shared reviewer and verifier agents.
- Keywords: workflow, agents, rules, roles
- Use when: Building this slice of the workflow audit.
- Skip when: Other work.

# Problem
- Reviewer and verifier agents exist only in archeotech-dotfiles (`qml-reviewer`, `visual-verifier`) and lambda (`mr-review`).

# Scope
- In:
  - Generic `.claude/agents` definitions in cr-0w built from those and the `review` skill, with `model:` set from the role cards, linked into repos the way lambda links `mr-review`.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: One personal repo runs each agent on a real diff.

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
- Priority: Medium
- Rationale: Gap found by the workflow audit (vault `CR-0W/Research/workflow-audit/Workflow audit.md`).

# Notes
- Dependencies: After 4.
- Branch: `item-428-shared-agents` (not on main yet; the hub lands it). Commit 351aba9e builds it.
- Built: `.claude/agents/cr-0w-reviewer.md` (model opus, Reviewer card default for work MRs) and
  `.claude/agents/cr-0w-verifier.md` (model sonnet, Verifier card), from the dotfiles `qml-reviewer` and
  `visual-verifier` agents, the lambda `mr-review` skill and the hub `review` skill. Repo-specific checks stay in
  each repo's own skill; the reviewer loads it first.
- Linking: `bin/crow-agents link|unlink|status|list <project|path>` makes absolute symlinks in
  `<repo>/.claude/agents/`, like lambda's `.claude/skills/mr-review` link. Never replaces a real file; adds the
  path to `.git/info/exclude` when git does not ignore it. Runbook `runbooks/shared-agents.md`, forge brick.
  Tests: `tests/test_crow_agents.py` (10 pass).
- Choice: one reviewer file at opus. Personal self-review (card says Sonnet) spawns it with `model: sonnet`.
- Skipped: no link made into any repo, nothing written outside this worktree. AC1 is the owner's.
- Suite: 6 failures, all also failing on main (butler_guard write flags x3, isolation continue run,
  module inventory `GET /api/autopilot`, nest_settings ENGINE_PAGES `usage`).
- AC1 (owner, after the branch lands on main), on the personal dotfiles repo. Steps 1-2 run from the hub main checkout:
  1. `bin/crow-agents link dotfiles`
  2. `bin/crow-agents status dotfiles`
  3. `crow term dotfiles "Spawn the cr-0w-reviewer agent on git diff HEAD~1..HEAD in this repo and print its report unchanged"`
  4. `crow term dotfiles "Spawn the cr-0w-verifier agent on the last commit of this repo with the criterion: the repo gate in CLAUDE.md passes. Print its table unchanged"`
  5. Done when both reports come back (reviewer: Patterns line, three sections, verdict; verifier: table,
     verdict). Then close this item.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T21:52:12.544545+00:00 | cdx | b27c010dcce54b31baca14f9762acbfa | item-428-shared-agents | running |  |  |

# R1 landing 2026-12-16
- Closed: the cr-0w-reviewer and cr-0w-verifier agents both ran on a real diff (d68cc7b0) during the R1 landing.
