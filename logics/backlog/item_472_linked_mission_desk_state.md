## item_472_linked_mission_desk_state - Linked missions show the right state, tag and live session on the Desk
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: High
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A mission-linked repo session working on an MR's threads shows in Needs you with a PICK tag although nothing waits on the owner, and once the session wraps the mission gives the owner no way to message it.
- Keywords: linked mission, Desk, needs you, PICK, deskTag, linkedMission, roll-up, children registry, message
- Use when: changing work feed roll-up for linked missions (crow-core work.go) or Desk tags (deskPanes.ts).
- Skip when: missions the core runs itself.

# Problem
- Case 2026-12-17, mission 20261217-build-<work-repo>-es-52c57a413a (threads on MR !275):
  1. Roll-up: linkedMission takes the most urgent state of its linked work. MR !275 is linked by branch and is "needs" ("2 threads open"), so the mission is "needs" ("mr: 2 threads open") while its own session is the one fixing those threads.
  2. Tag: deskTag (tools/nest/src/data/deskPanes.ts:150) tags every mission in needs as PICK, whatever the reason. PICK should mean an open choice in the Inbox.
  3. Message: after the session ran /wrap, its child entry (h-20261217-152549-b009) left the children registry although the process (pid 3906223) stayed alive at its prompt. From the mission the owner could not tell it to push.
  4. Message box: typing in the mission detail only saved a note for the next run. The live session never got it.
  5. Three rows: the work feed listed the mission (needs), its session (working) and MR !275 (needs) as three Desk units for one piece of work.

# Scope
- In:
  - S1 An MR's open threads do not roll up as needs into a linked mission while a live session of that mission works on the MR branch; the mission takes the session's state.
  - S2 deskTag picks the mission tag from its reason: PICK only for an open Inbox choice, ASK for a question, the MR tags (REVW, THRD) for an MR roll-up.
  - S3 A linked mission's detail always offers Message to its live session, and a session that wrapped but is still alive stays in the children registry as idle, not ended.
  - S4 On a linked mission with a live session, the message box sends to that session. A note for the next run only when no session is alive, and the box says which one it does.
  - S5 One Desk row per piece of work: a linked mission, its sessions and runs, and the MR it works on fold into the mission row. The row takes the most relevant state (session working or idle; MR needs only once no session is live) and its detail carries the session actions (Message, Allow, Answer) and the MR tabs (overview, review, threads, pipeline). The MR still shows on the MRs screen; the "MRs need you" line skips an MR folded into a mission.
- Out:
  - The MR threads tab gap (item_471).

# Acceptance criteria
- AC1: With a live linked session on the MR branch, the mission row is working or idle, not needs, while the MR row keeps its own state.
- AC2: A mission in needs with no Inbox choice never shows PICK; each reason maps to one tag, covered by a deskTag test table.
- AC3: After /wrap in a live linked session, the mission detail still has Message and the child shows idle in crow children.
- AC4: A mission with a real Inbox choice still shows PICK and needs.
- AC5: Text typed in a linked mission's message box while its session is alive reaches that session (seen in its transcript); with no live session it is saved as a note, and the box labels which.
- AC6: The !275 case renders as one Desk row (mission + session + MR), in the pane of the session's state, with Message and the MR threads tab in its detail.

# AC Traceability
- AC1 -> S1. Proof: work.go test with a linked session and a needs MR on the same branch.
- AC2, AC4 -> S2. Proof: deskPanes test table.
- AC3 -> S3. Proof: live check on a wrapped session.
- AC5 -> S4. Proof: live check, message lands in the session transcript.
- AC6 -> S5. Proof: deskPanes test with a mission, a session and an MR sharing a mission id.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (none, owner order in the hub on 2026-12-17)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: False Needs you rows and a session the owner cannot reach break trust in the Desk (R2b).

# Notes
- 2026-12-17: raised by the owner on the !275 threads mission. Sibling of item_471.
- 2026-12-17: owner added S4 (message box) and S5 (one row per piece of work instead of three).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

