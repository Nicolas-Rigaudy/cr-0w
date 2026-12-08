## item_278_desk_hides_the_butler_from_its_session_list - Desk hides the butler from its session list
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 80%
> Confidence: 75%
> Progress: 100%
> Complexity: Low
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-07 10:14:08

# AI Context
- Summary: The butler's own Claude process shows up in Desk's session and run lists. Picking it shows the butler conversation in the main panel, next to the same conversation in the side panel. Hide it from Desk.
- Keywords: nest, desk, butler, sessions, duplicate
- Use when: which agents Desk lists.
- Skip when: butler chat content.

# Problem
- `crow runs` lists the butler as `crow-butler (not dispatched by crow)` under background runs: the session scan picks up its headless `claude -p` (cwd `local/state/crow-butler`, `--system-prompt-file local/state/butler/persona-*.md`).
- Desk lists it like any other agent, so the butler conversation shows twice on screen: side panel and main panel.

# Scope
- In:
  - Tag the butler process where agents are gathered (crow-sessions / core dispatch section), from its cwd or persona file, as `kind: butler`.
  - Desk, Ops and the hero skip `kind: butler`. `crow runs` and `crow doctor` show it on one line as the butler, not as a run.
- Out:
  - The side panel chat itself.

# Acceptance criteria
- AC1: With the butler live, Desk lists no butler row at 1440x900 and 900x700.
- AC2: `crow runs` shows the butler once, labelled butler, not under background runs.
- AC3: Tests cover the tag (pytest or go test); tsc and vitest pass.

# Links
- Request: `req_068_a_full_work_day_from_nest_without_a_terminal`. Related item_176 (butler chat).

# Priority
- Priority: Medium
- Rationale: confusing, not blocking.

# Notes
- Owner 2026-11-25: the butler chat shows both in the side panel and in the Desk session list. Desk's own ask box stays.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Decision framing
- Merged from item_288 (2026-11-25): the butler brief (dispatch, sessions) leaves the butler out so it stops reporting itself as a working run; hero running count and deskPick default skip it; Ops still counts butler cost under its lane. Seen in owner screenshot 20261125_141736.png.

# AC Traceability
- request-AC1 -> This backlog slice. Proof deferred to slice closeout.
- request-AC2 -> This backlog slice. Proof deferred to slice closeout.

# Audit 2026-12-08
- Progress set to 70%. Built: 820a0fd (2026-12-03): crow-runs skips hosted butler chat (is_hosted_chat) so it is no run or session in the feed. Left: No explicit kind: butler tag; AC2 labelled-butler line in crow runs and tests unproven

# Closeout 2026-12-08
- AC1: Desk reads `crow runs json` agents; the butler (stream-json chat) is never an agent row since 820a0fd, so Desk lists no butler at any size.
- AC2: `crow runs` shows "butler live" once in its header; the JSON carries `butler: {live, pids}` (runs.schema.json).
- AC3: tests/test_crow_runs_pid_reuse.py::test_hub_butler_stays_out_of_the_work_feed covers the drop and the label; no TS change.
