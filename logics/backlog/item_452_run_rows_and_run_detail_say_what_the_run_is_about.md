## item_452_run_rows_and_run_detail_say_what_the_run_is_about - Run rows and run detail say what the run is about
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
- Summary: (unfilled: replace before this doc is used)
- Keywords: run, rows, detail, say, about
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- Owner 2026-12-15 (screenshots 20261215_153957 and 154003): a Desk row named "lane-d2" says nothing about the run. Its detail shows only "run done" with Account, Last action and Item as "—", although the run has an account, a prompt, an end state and a full report. "Open mission" opens a blank page.

# Scope
- In:
  - Desk row: the label stays, the sub line shows the run's end state, or the first line of its prompt when no end state was given.
  - Run detail Overview: account, model, items named in the prompt, end state, and the final report (landed and skipped) once the run is done. Read them from what crow-runs already stores (run record, prompt file, report).
  - Open mission: fix the blank page for a linked mission (feed_state), or hide the button when the run has no mission.
  - Dispatch: warn on a bare label like "lane-x" without an end state (no refusal).
- Out:
  - The rest of item_297 (Ops capacity, AFK batch).

# Acceptance criteria
- AC1: The lane-d2 run (c0fd24ec) shows its end state on its Desk row and its account, model, end state and report in its detail.
- AC2: Open mission on a run either opens a filled mission page or is not shown.
- AC3: Fixture and render tests cover AC1 and AC2. Screenshots are skipped in runs.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.
- request-AC2 -> This backlog slice. Proof: promotable backlog item.
- request-AC3 -> This backlog slice. Proof: delivery chain includes a task-ready backlog item.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Built 2026-12-15 on branch mission/lane-g. Core: work feed `sub` (mission end state, else first prompt line from the ledger prompt copy), run report `model`, `prompt`, `end_state`. Nest: row sub line, run detail (account, model, item, end state, report), Open mission shows only when a run exists. Dispatch warns on a bare label without an end state.
- Screenshots skipped (AC3). Detail fields load after render, so tests cover the pure parts and the row.
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

