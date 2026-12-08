## item_224_mail_to_answer_and_reply_drafts_in_the_nest_inbox - Mail to answer and reply drafts in the Nest Inbox
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90
> Confidence: 85
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-11-19 18:09:16

# AI Context
- Summary: Mail that needs an answer shows in Inbox; the owner asks for a draft, reads and edits it in Nest, and crow saves it as a draft in the mailbox. Never sends. Backend is configurable so Paul's M365 setup and the owner's Graph setup both work.
- Keywords: nest, inbox, mail, draft, reply, graph, m365, backend, never send
- Use when: building mail rows, the draft flow or a mail backend.
- Skip when: calendar actions (item_179 keeps them), Teams.

# Problem
- The owner answers mail in Outlook or a terminal session; item_179 and item_092 planned the pieces but nothing is built.
- Owner rule: mail is drafts only, never sent, even when asked to reply. item_179 planned a `send` step; it is dropped here.
- Paul built the same flow by hand (hub skeleton, worka formatting, post-write checks) and asks for a generic draft pipeline with a configurable backend (req_064).

# Owner decisions (2026-11-19)
- The second user builds the Outlook COM backend (from WSL), next to Graph on a branch from main and sends a patch; review it here like item_229.

# Scope
- In:
  - Mail rows in Inbox (kind `mail`): sources from `crow-today` (`/api/state/today`), rule file `local/mail-rules.md` (item_091) decides what needs an answer.
  - Draft pipeline: input one file per draft (message id, body, tone, signature, attachments); backend adapter (`graph` via crow-today, `connector` hub session, `codex-app`); post-write check (body visible, one signature, attachments present).
  - Nest: mail detail, 'Draft a reply' (starts a small run from item_092), draft shown editable, 'Save draft' writes it to the mailbox and the row moves to Done.
  - Background drafter of item_092 feeds the same rows.
- Out:
  - Send. Calendar and RSVP (item_179). Teams.

# Acceptance criteria
- AC1: A mail that needs an answer shows in Inbox with its thread readable in full.
- AC2: Draft a reply → editable draft in Nest → Save draft → the draft is in the mailbox Drafts folder with the edited text; nothing is sent.
- AC3: Post-write check flags a missing signature or attachment.
- AC4: Backend switch in config; the graph backend works on the owner's mailbox.

# AC Traceability
- req_063_nest_pages_and_inbox_as_the_home_for_everything_that_waits-AC -> This backlog slice. Proof: A mail that needs an answer shows in Inbox with its thread readable in full.

# Dependencies
- Inbox kind model item. item_091 rules file. Graph scopes check (item_179 note).

# Links
- Request: req_063_nest_pages_and_inbox_as_the_home_for_everything_that_waits.

- 2026-12-03: reader v2 shipped (9160f6d): sender avatar, folded Outlook history, lists and links. Live Save draft through Nest's API on a real flagged mail: reply saved in Outlook Drafts with signature and quoted thread, nothing sent, test draft deleted after. AC2 proved live.
# Priority
- Priority: High
- Rationale: Mail is the biggest daily answer load and has no flow yet.

# Notes
- Merges the draft parts of item_179 and item_092; those items keep calendar and the timer.
- Engine slice (task_025) taken 2026-11-23: `bin/crow-mail-draft` with graph/com/connector backends, image signature, `crow-today draft` as its wrapper. AC3 and AC4 proved (AC4 live on graph). Left: Inbox rows and the Nest draft flow (AC1, AC2 UI), including the Nest route that calls `save`.
- Nest slice shipped 2026-12-03 (c8c42a6): `crow-today thread|draft --json`, core routes `GET /api/today/{id}/thread` and `POST /api/today/{id}/draft` (text via a temp file), Inbox reader with the thread newest first, reply box, Reply all, Save draft. AC1 proved live (real thread read through the tailnet route). AC2 proved on fixtures, the Go route tests and the headless walk (`scripts/mail-inbox-check.mjs`). Left: one live Save draft from Nest on a real mail, then close.
- Task `task_025_mail_to_answer_and_reply_drafts_in_the_nest_inbox` was finished via `logics-manager flow finish task` on 2026-12-08.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-11-19T17:18:15.712328+00:00 | second user | item-224-com | Outlook COM backend and draft pipeline | succeeded | https://github.com/Jilanos/cr-0w/tree/item-224-com | crow-mail-draft + COM bridge; live COM draft created, checked, deleted |

# Tasks
- `task_025_mail_to_answer_and_reply_drafts_in_the_nest_inbox`
