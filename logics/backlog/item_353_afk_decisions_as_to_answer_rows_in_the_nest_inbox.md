## item_353_afk_decisions_as_to_answer_rows_in_the_nest_inbox - AFK decisions as To answer rows in the Nest Inbox
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Core reads the decisions an AFK run leaves for the owner and serves them as decision rows in the Nest Inbox To answer list; answering one records the pick and the row leaves.
- Keywords: afk, decisions, answer, rows, nest, inbox
- Use when: building item_223 AC2.
- Skip when: mission questions (already rows), the AFK return page layout.

# Problem
- AFK runs pause on owner decisions, listed in `summary-<date>.json` (projects[].decisions[{q, context, recommend, rows, options}]) and shown only on the AFK return page. They never reach the Inbox, so the owner answers them in chat.

# Scope
- In:
  - Core source: read the open AFK summary (`local/state/afk/summary-*.json`, latest night) and expose each unanswered decision as an inbox row of kind decision (id `afk:<date>:<project>:<n>`, options, recommend, images as vault links).
  - Answer route: POST with the picked option and an optional note appends the answer to `local/state/afk/decisions-<date>.md` (the file the afk skill already reads) and writes an owner action event; the row leaves To answer and shows under Done today.
  - Nest: rows reuse the decision reading pane (options, recommended, Pick, Hide); route line says the answer goes to the AFK queue.
  - Badge counts these rows (item_223 AC5).
- Out:
  - Changing how the afk skill writes the summary.
  - Images inside the Inbox (link out to the compare page).

# Acceptance criteria
- AC1: A summary with 2 decisions yields 2 decision rows in To answer on live data, with options and the recommended one.
- AC2: Picking an option writes the answer line to decisions-<date>.md and an owner action event (surface nest); the row leaves To answer and the badge drops by one.
- AC3: A decision already answered in decisions-<date>.md does not come back as a row after a core restart.
- AC4: Go route tests and Inbox tests cover rows, answer and 409 on a stale or unknown id.

# AC Traceability
- item_223-AC2 -> AC1, AC2. Proof: live walk with a two-decision summary.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_057_nest_on_the_laptop_replaces_the_owner_s_terminals`
- Parent: `item_223_nest_inbox_home_for_everything_that_waits_on_the_owner`
- Depends on: `item_223_nest_inbox_home_for_everything_that_waits_on_the_owner` (Inbox kinds and pane, built).
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Last open criteria of item_223 (Inbox home).

# Notes
- Split from item_223 on 2026-12-03 (AC2). The return page layout of crow-afk-page stays the source of the decision shape.
- Defect found 2026-12-23 (run now-inbox-question-detail, 56758a37): a decision id is its position in the summary list. A question inserted first took an already answered id, never showed as open, and shifted every later one. Order restored by hand. Lasting fix: a fixed id per question, or an answer tied to its wording.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |


# Delivery (2026-12-03)
- Core: `internal/mission/afk.go` reads the latest summary (projects as a list or a map) and serves each decision as an open `choice` row; `decisions-<date>.md` is the answer state. Routes `GET /api/decisions/<id>`, `POST /api/decisions/<id>/answer`; hide through `/api/inbox/<id>/hide`. The store version includes the AFK files' stamp.
- Nest: AFK rows use the decision reading pane (context, options, recommended, Pick, Hide); the route line names the AFK queue file.
- Tests: `internal/api/afk_test.go` (rows, answer line and action log, 400/404/409, projects as a map); Nest `answer.test.ts` and `inbox.test.ts`.
- Live walk on the installed core with a synthetic two-decision summary (removed after): 2 rows; Pick B with a note wrote the line and the `afk-answer` action (surface nest); the row left To answer (4 → 3); after a core restart it stayed answered and a second answer got 409.
- Runbook: `runbooks/core-service.md` lists the routes.
