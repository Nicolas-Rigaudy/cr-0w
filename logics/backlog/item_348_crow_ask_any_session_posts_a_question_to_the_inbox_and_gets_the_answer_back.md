## item_348_crow_ask_any_session_posts_a_question_to_the_inbox_and_gets_the_answer_back - crow ask: any session posts a question to the Inbox and gets the answer back
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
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
| 2026-12-02T11:43:19.330318+00:00 | cdx | be9b48b0d5464cc7bb63673b84aa9c12 | afk-crow-ask | running |  | Core, CLI and API landed: ask records, ask inbox rows, POST /api/asks/{id}/answer, crow ask post&#124;wait&#124;show&#124;list&#124;cancel, cdx send with no label, closed-session wait, tests. AC1 CLI, AC3, AC4, AC5 done. Open: Nest answer panel for ask rows (AC1 Nest, AC2), live delivery not verified headless, core restart needed. |

