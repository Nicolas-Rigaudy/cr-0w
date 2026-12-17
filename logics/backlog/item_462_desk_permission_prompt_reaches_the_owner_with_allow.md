## item_462_desk_permission_prompt_reaches_the_owner_with_allow - Desk permission prompt reaches the owner with Allow
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A session blocked on a tool permission prompt shows in Desk as "asks Bash" but the owner gets no question with Allow or Deny.
- Keywords: desk, permission, prompt, reaches, owner, allow
- Use when: fixing how Desk and the Inbox surface a live session's permission prompt.
- Skip when: the prompt is a crow ask in the Inbox (item_463) or an MR thread.

# Problem
- A session's push permission prompt showed on Desk as "asks Bash". It never reached the owner as a question with Allow, so the owner could not answer it from Nest.

# Scope
- In:
  - Find where the prompt is detected (work feed `needs` with `asks <tool>`) and why no answerable question follows.
  - Desk Needs you row for a permission prompt shows the command and Allow / Deny that answer the live prompt.
  - Phone and laptop.
- Out:
  - New approval rules: agent messages still carry no approval (crow_approval).

# Acceptance criteria
- AC1: A live session at a permission prompt shows on Desk with the command and Allow / Deny.
- AC2: Allow or Deny reaches the session prompt and the row leaves Needs you.
- AC3: Go and vitest tests; shots laptop and phone.

# AC Traceability
- AC1 -> this slice.
- AC2 -> this slice.
- AC3 -> this slice.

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
- Rationale: Bug the owner hit in Nest (road_003 R2a, logged 2026-12-17).

# Notes
- Reported by the owner on 2026-12-17 through the hub.
- Cause: a push in a work repo is a work approval. crow-prompt offered Deny only and Nest showed a disabled "Open in approvals" button for a screen that was never built, so Desk showed Answer and never Allow.
- Pick (no owner question, per prefs): the owner's own click in Nest is the approval. A work approval offers Allow once and Deny; Allow needs a second step that quotes the exact command, and the core and crow-prompt refuse an allow whose confirm text differs from the prompt (409). The agent origin stays shown. Old records with Deny only still get Allow.
- Desk row names the command ("asks Bash: git push ..."); Allow is the main action on the unit footer and in the chat card.
- Shots: laptop and phone, gundam dark, rail folded (list, chat card, confirm step, sheet). Scroll audit clean.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

## Close note
- Review fix: allow on a work approval is refused over the core unix socket (403), refused on a text cut at 2000 chars (`truncated`, Deny only in Nest), and `crow-prompt answer --option allow` is an owner-only risky action (`approve`), so agents and runs cannot approve.
- Landed on main with the exact-command confirm on Desk, Chat and Inbox.
