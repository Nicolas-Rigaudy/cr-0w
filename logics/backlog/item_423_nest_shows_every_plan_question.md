## item_423_nest_shows_every_plan_question - Nest shows every question of a plan, report or mockup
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
- Summary: Nest shows every question of a plan, report or mockup.
- Keywords: workflow, agents, rules, roles
- Use when: Building this slice of the workflow audit.
- Skip when: Other work.

# Problem
- Nest showed only some crow-block questions of a plan; the owner could not find them (mission v3, v4).

# Scope
- In:
  - Each crow-block question renders as an Inbox row with its choices, whatever the verdict, answerable there.
  - Read both paths before picking: render every `questions` entry in `Inbox.tsx`, or have the crow-core gate event add one row per question as `outbox/questions.json` does.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: A needs-input plan with three questions shows all three with their choices in Nest on laptop and phone.
- AC2: Answers reach `answers.vN.md`.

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
- Dependencies: After 1.
