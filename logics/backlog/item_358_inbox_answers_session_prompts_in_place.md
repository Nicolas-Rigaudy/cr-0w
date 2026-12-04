## item_358_inbox_answers_session_prompts_in_place - Inbox answers session prompts in place
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 95
> Confidence: 95
> Progress: 100%
> Complexity: Low
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Owner: crow
> Indicators reviewed: 2026-12-04 13:58:25

# AI Context
- Summary: Session prompts in the Inbox (AskUserQuestion, permission asks) get the same in-place answer as Desk: option buttons, notes, allow and deny, without opening Desk.
- Keywords: nest, inbox, askuserquestion, prompt, permission, answer, desk
- Use when: answering a session prompt from the Inbox.
- Skip when: crow ask rows (already answered in the Inbox reading pane).

# Problem
- Owner 2026-12-03: a small AskUserQuestion can be answered from the terminal, from Desk, or from the Inbox. In the Inbox every waiting item must be answerable; in Desk a small one must not need a page switch.
- Desk already answers prompts in place (`screens/Desk.tsx` promptView, item_193). The Inbox lists them as `prompt` rows with only an Open button that jumps to Desk (`screens/Inbox.tsx` actions for `p.kind === 'prompt'`).

# Scope
- In:
  - Inbox reading pane and phone sheet render the session's pending prompt with the same component Desk uses (options, multi-pick, notes, other, allow once, deny). Extract it to a shared ui component if it lives in Desk.
  - The answer goes through the same act calls as Desk and the row leaves at once (item_355 behaviour when it lands).
  - Open stays as a secondary action.
- Out:
  - Permission rules, crow ask, Desk layout.

# Acceptance criteria
- AC1: An AskUserQuestion pending in a session is answered from the Inbox on 368x812 and 1440x900; the session continues and the row leaves.
- AC2: A permission prompt shows Allow once and Deny in the Inbox and both reach the session.
- AC3: Desk and Inbox render prompts from one shared component (test on both screens).

# AC Traceability
- request-AC -> This backlog slice. Proof: AC1.
- AC1 -> Proof: e384fad; `scripts/prompt-inbox-check.mjs` walks /inbox?item=w:session:6161 at 1440x900 and 368x812 (gundam dark), answers both questions, the row leaves; shots in vault CR-0W/Research/inbox-prompts.
- AC2 -> Proof: e384fad; same walk on w:session:5151 shows Allow once and Deny, Allow once reaches the session and the row leaves; `Inbox.prompt.test.tsx` sends allow and ask through the fixture act calls.
- AC3 -> Proof: e384fad; `ui/PromptAnswer.tsx` renders in Desk and Inbox; `Inbox.prompt.test.tsx` checks `dk pa` on both screens in catppuccin and gundam.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Request: req_077_sessions_ask_the_owner_through_the_nest_inbox.
- Related: item_193 (Desk prompt answers), item_223 (Inbox kinds).

# Priority
- Priority: High
- Rationale: Small, and makes the Inbox the one place where everything can be answered.

# Notes
- Created 2026-12-03. Order: first of the Inbox chain, before item_348.
- Done 2026-12-04: a session row also leaves once its session stops waiting (core refresh), not only on the answered mark.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
