## item_495_steer_a_running_mission - Steer a running mission with a note it reads next
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 80%
> Progress: 0%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: `crow steer <mission> "text"` and a core endpoint append an owner note to the mission. The next round's brief or resume carries it. A probe checks whether the run guard hook can show it mid-run.
- Keywords: steer, mission, note, resume, round, crow-run-guard, hook, additionalContext, core endpoint
- Use when: letting the owner orient a mission that is running.
- Skip when: answering a parked mission (item_177 already does it).

# Problem
- A running research mission cannot be oriented. Answers are read only when a round ends, and the Nest chat box (item_177) sends only to parked missions and live sessions.
- Owner comment on the third queue flow pass: missions create a row in which the owner cannot orient the research or interact.

# Scope
- In:
  - Core: `POST /api/missions/<id>/steer` appends `{at, text}` to `steer.jsonl` in the mission folder and logs a `steer` event. Butler tool `mission_steer` calls it.
  - CLI: `crow steer <mission> "text"`; `crow mission show` lists the notes.
  - Next round: brief.md and resume.md list unread steer notes under `## Owner steer` at the top; core marks them read once the round starts.
  - Probe: whether `crow-run-guard` (PostToolUse) can return the unread notes as additional context while the run works. If it works, the notes show mid-run and are marked read there. Record the result in this item. A live message into a cdx session stays an upstream ask.
- Out:
  - The Steer box in Nest (item_497).
  - Steering live sessions (they already take typed text).

# Acceptance criteria
- AC1: `crow steer` on a running scratch mission writes the note, and the next round's brief shows it (runbooks/mission-e2e-scratch.md).
- AC2: A note is shown once (test).
- AC3: The probe result is recorded with the command used; merged to main.

# AC Traceability
- request-AC5 -> AC1, AC2, AC3. Proof: steer from the CLI.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_090_work_kinds_rework`
- Primary task(s): (none yet)
- Related: `item_177_chat_inside_any_session_or_mission_run_from_nest` (done), `item_488_mission_resumes_stay_warm_and_never_re_ask_a_decided_question` (Ready, resume brief).

# Priority
- Priority: Medium
- Rationale: Queue flow step 2 or the kinds section of the same note.

# Notes
- Read `local/owner-prefs.md` first.
- If item_488 changes how resumes start, build the steer lines on its resume brief.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
