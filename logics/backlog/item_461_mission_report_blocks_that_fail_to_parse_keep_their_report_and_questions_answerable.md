## item_461_mission_report_blocks_that_fail_to_parse_keep_their_report_and_questions_answerable - Mission report blocks that fail to parse keep their report and questions answerable
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 90%
> Progress: 90%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Core reads common crow block slips, parks unreadable reports as "needs you", runs check their block, Nest answers any mission that asked, read-only runs write to the vault crow folder.
- Keywords: mission, report, blocks, fail, parse, questions, answerable
- Use when: a mission report fails to parse, or a finished mission still has a question.
- Skip when: the work is about report content quality or new mission kinds.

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

## Proofs (branch item-461-report-parse)
- AC1: `contract/lenient_test.go` parses both scrubbed blocks (`testdata/slip-review.v1.md`, `slip-report.v1.md`) into a version with slips. `internal/mission/reportparse_test.go` TestTickSlipBlockFinishes: a slip block finishes the run with a `contract_slip` incident.
- Step 2: TestTickReportParseParks: an unreadable block moves the mission to waiting with the error and its files, never failed. The Desk Why falls back to the incident (`internal/work/work.go`).
- AC2: `crow core contract check <file>` (`contract_cmd.go`). The brief tells every run to run it before it ends (`internal/brief/brief.go` CheckCommand, brief template and example). The resume note after a parse failure repeats it. Review runs may call it (`crow_lib._CONTRACT_CHECK`, test_review_allowlist_runs_the_contract_check).
- AC3: `POST /api/missions/{id}/reply` (`internal/mission/reply.go`). Tests: TestReplyOpenQueuesAndResumes, TestReplyOpenDoneAndRefusals, TestReplyReachesDoneMission. Nest Desk `MissionReply` box in the Overview tab; `src/screens/Desk.test.tsx` "reply to a mission with no row (item_461)" and the route test in `src/data/actions.test.ts`.
- AC4: research and write missions (permission read-only) dispatch with `--notes`: crow-runs adds the vault crow folder as a second write folder (Edit/Write rule plus --add-dir), the shared deny list unchanged. Plan runs already run free with that folder among their write roots (item_448). Tests: TestDispatchForNotesFolder, TestCrowRunsDispatchNotes, TestReadOnlyKindWritesItsDocumentToTheNotesFolder, test_notes_adds_the_vault_crow_folder_and_keeps_the_deny_list, test_notes_without_a_vault_folder_is_refused.

## Picks
- Lenient parse covers only the observed slips: a string artifact becomes `{path}`, `options` becomes `choices`, unknown question and choice keys drop, string choices get ids. Each slip is recorded as a warning. Unknown top-level keys and wrong types stay errors, so a real contract break still parks the mission.
- A parse failure moves the mission to waiting with a `report_parse` incident. A missing version file still fails: nothing to show.
- The reply route accepts done, failed, or waiting with no open row. A waiting mission with an open row answers that row. The reply is written as `answers.vN.md` and the mission requeues: the run resumes with the note.
- The Desk box reuses the existing ask form classes (pq, quote, inote, btn p). No new component or token.
- `--notes` goes only to read-only kinds. Review stays read only. The folder comes from the registry (`vault.crow_dir`), never from engine code.

## Open points
- No dark-theme shot of the Desk box yet.
- No live research probe run (AC4 proof is by tests only).
- Missions that already failed before this change stay failed. They can be answered through the reply box (failed state).
- A done mission shows the box once its questions load.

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
| 2026-12-16 | background agent | n/a | Lenient parse, parked reports, reply route, Desk box, notes folder | built on branch, not merged | none | go test, pytest, vitest, typecheck |


## Review fixes (2026-12-16)
- Pick: a parked mission takes a reply when it carries an incident, on core and Nest alike. A reply to a mission parked on budget or usage limit is the owner's own requeue, so it is allowed.
- A read-only run gets `--notes` only when a vault crow folder is set; without one crow-runs would refuse the dispatch.
- Left as follow-up nits: question key sets built from struct tags, label-valued `recommended`/`default` after bare-label choices, duplicate choice ids in mixed lists, the Desk reply box hidden when the questions fetch fails, and `crow core contract check` building in the hub tree from a sandboxed review run.
