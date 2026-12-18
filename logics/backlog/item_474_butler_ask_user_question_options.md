## item_474_butler_ask_user_question_options - Butler shows AskUserQuestion as option buttons
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: the butler's permission prompt tool parks AskUserQuestion as a question ask; Nest answers it with the AskDock option cards and core returns allow with updatedInput.answers.
- Keywords: butler, AskUserQuestion, permission prompt tool, AskDock, updatedInput, answers
- Use when: touching butler asks (core internal/butler/ask.go, Nest ButlerRail AskRow).
- Skip when: session prompts answered through crow-prompt (item_193), those answer by keys.

# Problem
- The butler runs with a permission prompt tool on core (item_253). AskUserQuestion went through the Allow/Deny path: Nest showed its raw JSON with Allow and Deny, and even Allow returned "The user did not answer the questions" because the allow carried no answers.

# Scope
- In:
  - Core: an AskUserQuestion ask carries its questions; the owner's answers come back as allow with updatedInput = input + answers (question text -> label, labels joined with ", " on multiSelect, Other text as is). Unanswered at expiry: a deny that tells the model to ask again in text.
  - Nest: the butler rail (laptop rail, Home, phone sheet) renders a question ask with AskDock, the same component Desk and Inbox use.
- Out:
  - Session prompts (item_193 keys path), new visual design.

# Acceptance criteria
- AC1: An AskUserQuestion permission ask parks with its questions and no Allow/Deny.
- AC2: The owner's answers return allow with updatedInput.answers keyed by question text; invalid answers are refused (400).
- AC3: Expiry or Cancel returns a deny that tells the model to ask again in text.
- AC4: The butler rail renders the ask with AskDock and posts the answers.
- AC5: Live check: a butler session with a 2-question AskUserQuestion answered from Nest receives both picks.

# AC Traceability
- AC1 -> internal/butler/ask_test.go. Proof: Go test.
- AC2 -> internal/butler/ask_test.go, internal/api/butler_test.go, mcp_cmd. Proof: Go tests.
- AC3 -> internal/butler/ask_test.go. Proof: Go test.
- AC4 -> tools/nest/src/ui/ButlerRail test. Proof: vitest.
- AC5 -> live check (see Notes).

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (none, bug)
- Primary task(s): (none yet)
- Related: item_253 (butler permission asks), item_193 (session AskUserQuestion answers)

# Priority
- Priority: High
- Rationale: the butler cannot ask the owner a question at all.

# Notes
- Branch: fix/butler-ask-questions (worktree cr-0w.wt/butler-ask-questions).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
