## item_348_crow_ask_any_session_posts_a_question_to_the_inbox_and_gets_the_answer_back - crow ask: any session posts a question to the Inbox and gets the answer back
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 100%
> Confidence: 95%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: crow ask CLI and core endpoint: a session posts an ask, the owner answers in Nest, the answer is delivered back to that session.
- Keywords: inbox, ask, nest, owner answer
- Use when: Building or debugging the ask pipe.
- Skip when: Nest UI work (349 to 351).

# Problem
- Only missions can put a question in the Inbox. Interactive sessions fall back to vault files and terminal prompts.

# Scope
- In:
  - `crow ask post --title T --question Q [--option label::description ...] [--recommend N] [--multi] [--other] [--attach FILE ...] [--project P]`: writes an ask record in core and prints its id. The asking session is recorded (cdx session id, account, project).
  - `crow ask wait <id> [--timeout S]` blocks until answered and prints the answer as JSON. `crow ask show|list|cancel`.
  - Core: ask records under `local/state/asks/`, served as Inbox rows of kind `ask` next to mission rows. Answer endpoint stores the answer and marks the row done.
  - Delivery: the answer goes to the live asking session through cdx send as the owner's words (no `--from` label). If the session is closed, the answer stays on the record and the next `crow ask wait` or session start reads it.
  - Attachments are copied into the ask record so the vault file can move without breaking the row.
- Out:
  - The rich Nest UI (349 to 351). A plain option list is enough to prove the pipe.

# Acceptance criteria
- AC1: `crow ask post` from a hub session creates an Inbox row visible in `crow inbox list` and Nest.
- AC2: Answering in Nest delivers the answer text into the asking session, which continues without terminal input.
- AC3: With the asking session closed, the answer is kept and `crow ask wait <id>` returns it.
- AC4: The delivered answer carries no agent label, and the approval guard treats it as the owner's message.
- AC5: Tests cover post, answer, delivery and the closed-session case.

# AC Traceability
- request-AC1 -> AC1, AC2, AC3

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed
- 2026-12-03 live test (ask 20261203-091422-93ec60): Nest Pick stored the answer and crow ask wait returned it (AC3 proven live). Push delivery failed: cdx send exit 1, no remote-control launch for the asking session. AC2 needs a session started with remote control.
- 2026-12-04 live test (ask 20261204-124915-87aed4, session in cdx channel mode): the owner picked in Nest at 13:54:17, core recorded `delivery: sent`, the answer reached the session as an unlabeled channel message and `crow ask wait` returned it. AC1 (inbox list + Nest), AC2 and AC4 (`crow_approval.channel_label` reads it as the owner) proven live. Validation: `go test ./...` 401 passed, `pytest tests` 1057 passed. Usage and the channel requirement: `runbooks/ask-the-owner.md`.

# Links
- Request: `req_077_sessions_ask_the_owner_through_the_nest_inbox`
- Depends on: none
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: owner asked 2026-12-02 to move reviews and choices into Nest soon.

# Notes
- Planned in the hub session 2026-12-02.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-02T11:46:56.785845+00:00 | cdx | be9b48b0d5464cc7bb63673b84aa9c12 | afk-crow-ask | succeeded |  | Core, CLI and API on branch item-348-crow-ask (not pushed: crow-prepush-check needs approval). Added GET /api/asks/{id}. AC1 CLI, AC3, AC4, AC5 done. Nest option list for ask rows is on side branch item-348-crow-ask-nest, NOT type-checked (no node_modules in the worktree). AC2 and AC1 Nest stay open; live delivery not verified headless; core restart needed after merge. |
