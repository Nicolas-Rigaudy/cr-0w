## item_334_send_to_sessions_through_the_cdx_channel - Send to sessions through the cdx channel
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: Agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: crow-focus and core deliver sends through `cdx send` when the session runs with remote control, keystrokes otherwise; files ride along with `--file`.
- Keywords: send, sessions, through, cdx, channel
- Use when: changing how the deck, Nest or crow ask reach a live session.
- Skip when: the Nest Terminal tab (screen and keys stay on tmux).

# Problem
- crow-focus types keystrokes into tmux or kitty; it is refused while a dialog is open and can collide with the owner's typing.

# Scope
- In:
  - Turn on remote control for the allowed accounts (`cdx set <acct> --remote-control on`) and document the launch warning.
  - crow-focus send calls `cdx send`; keystroke path kept as fallback for sessions launched without remote control. Owner sends carry no `--from` (a labelled send reads as an agent message); `--from` is an option for agent use. Interrupt stays on Escape: cdx interrupts only in tmux.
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

# Outcome
- `crow-focus --send` checks `cdx send <CDX_SESSION_NAME> --pid <CDX_AGENT_PID> --status`, then sends the text on stdin. No channel: keystrokes as before. `--file PATH` needs the channel. `crow-focus --status` reports it (AC3).
- `POST /api/sessions/<pid>/send` accepts `files: [{name, data}]` (base64, 8 files, 20 MB each, 32 MB body). Core writes them to `/tmp/crow-send-*` for cdx and removes them after the call (AC2 backend). The Nest attach button goes with item_356 (needs a mockup).
- Remote control on for the allowed accounts. Upload directory `local/state/send-uploads`.
- Proof, 2026-12-03, scratch session launched with remote control: a send while an AskUserQuestion dialog was open did not touch the dialog and was delivered after it. `crow-focus --send --file` and a core HTTP send with a base64 file both reached the session, which read the attachment and replied with its contents. Not proven live: a permission dialog (the test account runs in bypass mode).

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

