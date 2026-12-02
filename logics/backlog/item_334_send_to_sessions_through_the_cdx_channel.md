## item_334_send_to_sessions_through_the_cdx_channel - Send to sessions through the cdx channel
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: (unfilled: replace before this doc is used)
- Keywords: send, sessions, through, cdx, channel
- Use when: (unfilled: replace before this doc is used)
- Skip when: (unfilled: replace before this doc is used)

# Problem
- crow-focus types keystrokes into tmux or kitty; it is refused while a dialog is open and can collide with the owner's typing.

# Scope
- In:
  - Turn on remote control for the allowed accounts (`cdx set <acct> --remote-control on`) and document the launch warning.
  - crow-focus send and interrupt call `cdx send --from crow` and `--interrupt`; keystroke path kept only as fallback for sessions launched without remote control.
  - Nest send route supports attachments through `--file` with `cdx config send-uploads` pointing at a Nest-readable directory.
  - Runbook update in core-service.md.
- Out:
  - Screen and keys routes of the Nest Terminal tab (still tmux).

# Acceptance criteria
- Send works from CLI and Nest while the target waits on a permission dialog.
- A screenshot sent from Nest appears in the session as an attachment path.
- `cdx send --status` is used to show whether a session can receive.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: Send works from CLI and Nest while the target waits on a permission dialog.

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

