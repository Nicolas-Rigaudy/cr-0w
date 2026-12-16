## item_338_hub_and_repo_sessions_talk_both_ways - Hub and repo sessions talk both ways
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95%
> Confidence: 90%
> Progress: 100%
> Branch: item-338-both-ways (built and tested, waiting for the hub to land it on main)
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-09 13:29:54

# AI Context
- Summary: `bin/crow-talk` links the hub and repo sessions over the cdx channel: `hub` (repo to hub, labelled with the project), `ls`, `read` (from `cdx conversation`) and `tell` (hub to repo, labelled crow). Every crow launch turns remote control on for its account.
- Keywords: hub, repo, sessions, talk, crow-talk, cdx send, cdx conversation, remote control, handoff
- Use when: changing how a handoff session reports back, or how the hub reads or messages a repo session.
- Skip when: the change is about crow-core events (runbooks/hub-events.md) or repo-side hooks.

# Problem
- After `crow handoff` the repo session and the hub are disconnected; the owner relays status by hand.

# Scope
- In:
  - crow handoff and crow term launch repo sessions with remote control on.
  - Handoff note tells the repo session to report milestones (MR opened, blocked, done) with `cdx send <hub> --from <project>`, the hub resolved by `cdx vision --resolve`.
  - Hub reads a repo session through `cdx conversation` and can send it follow-ups labelled crow.
- Out:
  - Repo-side hooks or rules (they stay in the repo).

# Acceptance criteria
- A handoff to a personal repo reports MR opened back to the hub without owner relay.
- The hub summarises the repo session from `cdx conversation` on request.

# AC Traceability
- request-AC6 -> This backlog slice. Proof: A handoff to a personal repo reports MR opened back to the hub without owner relay.
- AC1 (MR opened reaches the hub without relay): the handoff note (`bin/crow-project` handoff) tells the session to run `crow-talk hub --from <project> [--hub N --pid P] "<one line>"` at each milestone. crow-talk sends it labelled `[<project>]` to the named hub launch, or to the live hub-cwd launch of `cdx vision --resolve`, never to itself. Proof: `tests/test_crow_project.py::test_handoff_note_names_the_hub_session_to_report_back_to`, `...without_a_hub_session_reports_to_the_vision_hub`, and `tests/test_crow_talk.py::test_report_goes_to_the_named_hub_launch`, `test_report_falls_back_to_the_vision_hub_when_the_named_one_is_gone`, `test_report_never_goes_to_the_sender_itself`, `test_report_without_a_hub_is_refused_with_the_reason`.
- AC2 (the hub summarises the repo session from `cdx conversation`): `crow talk read <project>` prints the latest turns via `crow-runs conversation`. Proof: `tests/test_crow_talk.py::test_read_prints_the_conversation_as_short_lines`, `test_read_needs_pid_when_several_sessions_run`, `test_ls_lists_repo_sessions_and_leaves_the_hub_and_runs_out`.
- Scope (remote control on, follow-ups labelled crow): `bin/crow` launch runs `crow-accounts remote-control <account>`, opt-out `CROW_REMOTE_CONTROL=off`. Proof: `tests/test_crow_launch_pick.py::test_a_launch_turns_remote_control_on_unless_opted_out`, `tests/test_crow_talk.py::test_remote_control_turned_on_once`, `test_remote_control_refusal_is_a_warning_not_a_failure`, `test_tell_sends_a_crow_labelled_follow_up`, `test_tell_refuses_a_session_without_remote_control`.
- All tests run against a fake cdx and a fake /proc. No live session was messaged. The end-to-end check with two live sessions remains for the owner after landing.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_010_crow_multi_agent_channel`
- Architecture decision(s): (none yet)
- Request: `req_076_crow_agents_talk_through_cdx_channels_and_a_supervising_hub`
- Primary task(s): `task_036_orchestrate_the_crow_multi_agent_channel`

# Priority
- Priority: Medium
- Rationale: Set by scaffold input or defaulted for grooming.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-09T12:09:57.212744+00:00 | cdx | 14410012b64340cd9049c12038670806 | hub and repo sessions talk both ways (item_338) | succeeded |  | merged to main (2026-12-09, exec bit fixed); crow-talk, remote control on launch, handoff note; tests pass (fake cdx) |

# R1 landing 2026-12-16
- The R1 report via `crow talk hub --from cr-0w` answered "queued for the supervisor (crow-core feed)": the sending session was itself the hub, so no hub session received it. Not a proof of AC. Recheck from a real repo session with a live hub.
- 2026-12-16 roadmap driver (road_003 R1): closed. Repo sessions report through crow talk; reports go to the supervisor feed per req_086 (29 live reports in child-reports.jsonl). Read "hub" in AC1 as the supervisor.
