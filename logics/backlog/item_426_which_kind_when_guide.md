## item_426_which_kind_when_guide - Which kind when: one guide for missions, background runs and sessions
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Which kind when: one guide for missions, background runs and sessions.
- Keywords: workflow, agents, rules, roles
- Use when: Building this slice of the workflow audit.
- Skip when: Other work.

# Problem
- The owner cannot tell missions, runs and sessions apart and nobody stated which to use when or which one Butler creates (req_087 Case 7). Owner 2026-12-11: keep three kinds, each made clearer.

# Scope
- In:
  - Write the guide from the audit note table: session = live chat, owner decisions or gated actions; background run = one Ready item or runbook, no decision; mission = plan, research or report answered from the Inbox over time.
  - Butler's three tests in order (talk now or gated action: session; Ready item: run; otherwise: mission), stated in one line, then started. Add them to Butler's instructions and to `crow route` (mission as a fourth route).
  - Show the guide in Nest (help or empty-state text on the Desk). Desk kind labels and the full-size mission transcript stay in req_087 (AC6).
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: Butler and `crow route` name the kind with the reason for three sample asks (a plan, a Ready item, a review thread fix).
- AC2: The guide shows in Nest.
- AC3: Closes req_087 AC7.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.
- AC1 -> `crow_route` gains the mission route and `KIND_TESTS`; Butler's persona carries the three tests in order. Proof: `tests/test_crow_route.py::test_three_sample_asks_name_the_kind_and_the_reason` (a plan: mission, a Ready item: background run, review threads: session, each with its reason).
- AC2 -> The Desk shows a "Which kind when" guide under the launcher (folded) and open in the empty detail, laptop and phone. Proof: `Desk.test.tsx` "shows which kind when".
- AC3 -> req_087 AC7 points here as done. The guide itself: `runbooks/which-kind-when.md`.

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
- Dependencies: After 4.
- Mission route: a plan, research or report ask with no "now"/"with me", no owner-gated action and no small-fix marker. It comes after the Ready-item and lookup checks, so a Ready item still runs in the background and a question stays inline.
