## item_423_nest_shows_every_plan_question - Nest shows every question of a plan, report or mockup
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 85%
> Confidence: 80%
> Progress: 90%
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
- AC1 -> `PlanQuestions` in `tools/nest/src/screens/Inbox.tsx`. Proof: `src/ui/planAnswers.test.tsx`, shots in vault `CR-0W/Research/nest-plan-questions/` (laptop and phone, gundam dark).
- AC2 -> `words` on POST /api/missions/{id}/answer. Proof: `TestAnswerTakesWords`, `TestInboxGateTakesOnePointPerQuestion`.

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
- Branch: `item-423-plan-questions` (not merged). Commit: 05a32d32.
- Path chosen: Nest renders every question of the version on the plan, report or mockup row (smaller than one core row per question). Each answer is a draft per row and question, picks start on the recommended choice, and the send adds one `qN: ...` point per question through a new optional `words` field on the answer API. Go, ok and approve stay disabled while a blocking question has no answer.
- Run signals stay out of the Inbox: the item 457 tests still pass.
- Checks: nest vitest 733 passed, typecheck clean, `audit:scroll` no clipped content, crow-core `go test ./internal/api/ ./internal/mission/` passed. `gofmt -l` flags `internal/api/autopilot_test.go`, unchanged from main.
- Shots: vault `CR-0W/Research/nest-plan-questions/` (new `plan` target in `scripts/shots.mjs`). The live Nest dist was not rebuilt and core was not restarted.
- Remains: merge to main, rebuild the live dist, restart core so the `words` field is served. A question that also has its own outbox/questions.json row shows on both rows; left as is.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T21:41:51.442095+00:00 | cdx | 310aeaeb0197499d9182061101b222d2 | item-423-plan-questions | running |  |  |

