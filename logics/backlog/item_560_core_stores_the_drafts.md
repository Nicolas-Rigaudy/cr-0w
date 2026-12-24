## item_560_core_stores_the_drafts - Core stores the drafts
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 95%
> Confidence: 80%
> Progress: 0%
> Complexity: High
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Core keeps every unsent text, so laptop and phone show the latest one and a failed send gives it back.
- Keywords: nest, core, draft, store, sync, offline, version
- Use when: typed text is lost, or differs between laptop and phone
- Skip when: moving one more box onto the store (S6b)

# Problem
- Typed text lives in the browser tab. The other device never sees it.
- The owner decided that core stores the drafts and that both devices show the latest one.

# Scope
- In:
  - Core keeps the drafts in one file of its own state folder, readable by your user only. They stay out of the mission database, which can be deleted and rebuilt.
  - Each draft has its box, text, version, time of the last keystroke and device.
  - Nest saves 500 ms after the last keystroke and when the page is hidden. The device copy moves from the browser tab to storage that survives closing the browser.
  - Draft text never goes to a log. The stream says that drafts changed and carries no text.
  - A send names its draft and version. Core clears exactly that version, and a late save cannot bring it back.
  - The boxes that already use `ui/draft.ts` get this without a change on their screen. The Projects title search moves out, because it is a filter.
- Out:
  - Boxes that do not use `ui/draft.ts` yet: S6b.
  - Search and filter fields.

# Acceptance criteria
- AC1: A text typed on the laptop shows on the phone within 2 s, and the reverse.
- AC2: After a core restart and a closed browser, the text is still there on both.
- AC3: A text typed offline arrives on reconnect and does not replace a newer one.
- AC4: Typing causes at most two saves per second and no refresh of other sections.

# Transitions to test
One test per transition. Go tests cover core, component tests cover Nest.

| Transition | Test |
|---|---|
| empty to typed | Saved and served to a second client |
| typed to typed, other device | The later keystroke wins, whatever the arrival order or the device clock. The other text is offered once |
| typed to sending | The second client shows the locked box |
| sending to cleared | A late save of the old version is refused |
| sending to kept after a failure | Refusal, lost connection and core restart. The text is back on both clients |
| kept to typed or sending | A new keystroke and a second send |
| typed or kept to empty | Emptying the box clears it on both |
| typed or kept to expired | 14 days on a fake clock. 13 days keeps it |
| core away and back | The device copy is sent once |
| storage turned off | The box still works, with core as the only copy |

# AC Traceability
- request-AC2 -> This backlog slice. Proof: its acceptance criteria and transition tests.
- AC1 -> This item. Proof: to be recorded at build.
- AC2 -> This item. Proof: to be recorded at build.
- AC3 -> This item. Proof: to be recorded at build.
- AC4 -> This item. Proof: to be recorded at build.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_095_nest_shows_the_true_state_of_everything`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: S3 and S6b build on it.

# Notes
- Source: vault `CR-0W/Research/2026-12-24 Nest state machines plan.md`, approved by the owner on 2026-12-24. Read sections 2 and 5 before building.
- Execution order: step 7, beside steps 5 and 6 (section 4 of the plan).
- Files: a drafts store and route in core, a `drafts` section on the live stream, `ui/draft.ts`.
- Default approved on 2026-12-24: drafts expire after 14 days, and the text that lost is kept once.
- The rules for the latest text, two devices and core away are in section 2 of the plan, under Draft.

# Dependencies
- `item_558_a_failed_butler_or_supervisor_message_keeps_its_words`: first step of S3, not built yet.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
