## item_461_mission_report_blocks_that_fail_to_parse_keep_their_report_and_questions_answerable - Mission report blocks that fail to parse keep their report and questions answerable
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: mission, report, blocks, fail, parse, questions, answerable
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- Two research missions on 2026-12-16 finished their work but core marked them failed with "no version file": the crow block in report.v1.md did not parse (artifacts listed as plain strings; then an unknown field "options" in a question).
- The run report and outbox files exist, but Nest shows the mission as failed in Needs you. Its question cannot be answered there: the owner had no field to type in and answered in the hub chat instead.
- Runs also wrote the owner's document to the mission outbox when a vault write needed an approval they could not get.

# Scope
- In:
  - Core accepts the common contract slips (artifact as a string path, unknown question fields) with a warning, or the run gets the exact schema and a validator it runs before ending (`crow-core contract check report.v1.md` or similar).
  - A mission whose report block fails to parse keeps state "needs you" with the parse error and its files, never plain "failed".
  - Nest lets the owner answer a mission question from the Desk detail even when the mission is failed or done.
  - Research and plan runs may write to the vault crow folder without an approval (owner-prefs: documents go straight to the vault).
- Out:
  - New mission kinds; report content quality.

# Acceptance criteria
- AC1: A report.v1.md with `artifacts: [outbox/x.md]` or an extra question field yields a version, not "no version file".
- AC2: A run can check its crow block before it ends, and the brief tells it to.
- AC3: A failed or done mission that asked a question shows an answer box in the Desk detail; the answer reaches the mission.
- AC4: A research run writes its document to the vault crow folder with no approval prompt.

# AC Traceability
- AC1 -> core contract parse. Proof: go test with both failing blocks from 20261216-research-logics-roadmap-review and -report.
- AC2 -> mission brief template. Proof: brief text and the check command.
- AC3 -> Nest Desk mission detail. Proof: vitest plus a dark-theme shot.
- AC4 -> run permissions. Proof: one research probe run.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Nest and the agent system are the owner's top priority (2026-12-16); every failed parse hides finished work.

# Notes
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

