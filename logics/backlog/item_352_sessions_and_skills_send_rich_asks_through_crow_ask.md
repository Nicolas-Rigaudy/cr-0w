## item_352_sessions_and_skills_send_rich_asks_through_crow_ask - Sessions and skills send rich asks through crow ask
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95%
> Confidence: 90%
> Progress: 80%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-04 15:38:06

# AI Context
- Summary: Move the hub's and skills' review steps onto crow ask.
- Keywords: inbox, ask, nest, owner answer
- Use when: After 348 to 351 are live.
- Skip when: Before the pipe exists.

# Problem
- Runbooks, skills and memories tell sessions to use the vault, crow-compare and terminal questions for reviews.

# Scope
- In:
  - Runbook `runbooks/ask-the-owner.md`: when to use AskUserQuestion (quick, terminal) and when crow ask (anything worth an artifact: images, docs, reports, plans; big questions that need a long answer; more than 4 options; owner away from the terminal).
  - Update the skills and runbooks that review visuals or docs (design picks, weekly slides, AFK reports, mgmt-weekly draft review) to post through crow ask when Nest is reachable, terminal fallback otherwise.
  - The artifact still lives in the vault. The ask points at it.
  - Owner prefs and handoff prompts mention crow ask so repo sessions use it too.
- Out:
  - Changing what the skills produce.

# Acceptance criteria
- AC1: The runbook is indexed in `runbooks/README.md`.
- AC2: A design pick and a weekly slide review run end to end through Nest.
- AC3: A repo session started with `crow handoff` uses crow ask for a visual choice.

# AC Traceability
- request-AC5 -> AC2, AC3

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Request: `req_077_sessions_ask_the_owner_through_the_nest_inbox`
- Depends on: item_348 to item_351
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: owner asked 2026-12-02 to move reviews and choices into Nest soon.

# Notes
- Planned in the hub session 2026-12-02.
- 2026-12-04 build: `ask-the-owner.md` gained "Which tool" and "Recipes" (f319b2f). Design, AFK, canvas, deck, showcase, TUI and render runbooks, the weekly and mgmt-weekly skills, design prefs and owner prefs now point at crow ask, crow-compare as the fallback when Nest is down. Owner prefs reach handoff sessions (READ_FIRST).
- A lone image used to show nothing in the Inbox; it now opens as a picture tab with the doc verbs, so a weekly slide review works (3b4c4e2). `doc-inbox-check.mjs` answers a Markdown plan ask and a slide ask on fixtures, laptop and phone, gundam and cyber: all pass.
- AC1 met. AC2 and AC3 need real runs: the design pick closes with item_373/item_374 declutter boards, the slide review with the next Friday weekly, AC3 with the next handoff that needs a visual pick. Keep at 80% until then.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
- 2026-12-16 roadmap driver (road_003 R1): stays open: slide-review half and a visual ask from a handoff repo session are unproven.
