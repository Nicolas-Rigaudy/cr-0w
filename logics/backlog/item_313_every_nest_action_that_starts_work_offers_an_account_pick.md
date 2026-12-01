## item_313_every_nest_action_that_starts_work_offers_an_account_pick - Every Nest action that starts work offers an account pick
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Every Nest action that starts a session, run or mission lets the owner pick the account, with each account's state.
- Keywords: nest, action, starts, work, offers, account, pick
- Use when: an action starts claude work from Nest.
- Skip when: actions that only read or stop work.

# Problem
- Nest actions (Answer threads, Review, Repo session, Prep session, Retry, Run now, Resume) start work on the auto account. When auto finds no free account (all have a live session, or only an ask-first one is left), the action fails with a text error and the owner has no way to choose.

# Scope
- In:
  - One shared account pick in the confirm sheet of every action that starts work: auto by default, then each account with its state (free, live session, ask-first, quota left, blocked).
  - When auto fails, the sheet stays open with the reason and the pick focused.
  - A named busy account opens a second session (core already passes --on-busy allow for a named account).
  - Reuse ui/AccountField and the accounts section of the snapshot.
- Out:
  - Changing the auto pick order (crow-accounts).
  - Butler chat account (already has its own pick).

# Acceptance criteria
- AC1: Every action that starts a session, run or mission from Nest shows the account pick in its confirm sheet.
- AC2: The pick lists each allowed account with its state and quota left; never accounts are absent.
- AC3: An auto failure keeps the sheet open with the reason; picking an account and confirming starts the work.
- AC4: Picking a busy account starts a second session without a cdx prompt.
- AC5: Tests cover the pick on at least the MRs, Desk and Ops actions and the auto-failure path.

# AC Traceability
- AC1 -> this item. Proof: test or screenshot.
- AC2 -> this item. Proof: test or screenshot.
- AC3 -> this item. Proof: test or screenshot.
- AC4 -> this item. Proof: test or screenshot.
- AC5 -> this item. Proof: test or screenshot.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Owner decision 2026-12-01: "always offer a pick on all actions in the interface".
- Trigger: Answer threads on !251 failed with session_busy (the account had a live session). Fixed the picker in c699634: --on-busy fail now skips live accounts and says why.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
