## item_562_every_nest_text_box_uses_the_shared_drafts - Every Nest text box uses the shared drafts
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 90%
> Confidence: 80%
> Progress: 0%
> Complexity: High
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Moves every remaining Nest text box onto the draft store of core.
- Keywords: nest, draft, text box, inbox, desk, mrs, ops, settings
- Use when: a Nest box loses its text on leaving, reloading or changing device
- Skip when: the store itself (S6a) or the look of the Inbox answer fields (item_485)

# Problem
- Inbox: Typed mail replies are lost on leaving.
- Desk: The run and session forms and the mission reply are lost on leaving.
- MRs: An edited finding is lost on changing MR. The progress of a sent batch is lost on leaving.
- Projects, Ops, Settings: The health reason, the job text and unsaved settings are lost on leaving.

# Scope
- In:
  - Inbox: general notes, notes on a pick, other answers, page and board comments, change requests, mail reply.
  - Desk: mission reply, run form, session form. The quick task and tell box come with S6a.
  - MRs: finding text. Projects: health reason. Ops: job text. Brief: daily draft edit. Settings: values not saved yet.
  - Search and filter fields and page numbers stay on their device. A field that holds a secret is never stored.
  - Job text, settings and the daily edit remember the version they started from. When the original changed since, the box says so before saving.
- Out:
  - The size, look and shared components of the Inbox answer fields: they have their own item.

# Acceptance criteria
- AC1: For each box: type, change screen, reload, reopen the browser, open the phone. The text is there each time.
- AC2: "New build ready, reload" loses no text.
- AC3: "Use the other text" works in each kind of box.

# Transitions to test
One test per transition. Go tests cover core, component tests cover Nest.

| Transition | Test |
|---|---|
| empty to typed | One test per box, with a remount |
| typed to sending to cleared | One test per box with a good send |
| sending to kept after a failure | One test per box with a refused send |
| typed, item ended | The text can be copied and cannot be sent. For an ask marked "session ended" it can still be sent |
| typed, original changed | Job text, settings and daily edit show the notice |

# AC Traceability
- request-AC2 -> This backlog slice. Proof: its acceptance criteria and transition tests.
- AC1 -> This item. Proof: to be recorded at build.
- AC2 -> This item. Proof: to be recorded at build.
- AC3 -> This item. Proof: to be recorded at build.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_095_nest_shows_the_true_state_of_everything`
- Related: `item_485_inbox_answer_fields_and_pickers_share_one_design_system`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: It follows the store and the action layer on each screen.

# Notes
- Source: vault `CR-0W/Research/2026-12-24 Nest state machines plan.md`, approved by the owner on 2026-12-24. Read sections 2 and 5 before building.
- Execution order: step 12, beside step 14 (section 4 of the plan).
- Files: the boxes listed in the scope.
- If the related item lands first, the drafts go into its components. If not, that item takes over the draft keys.
- The board pick is written here when made: it shows a box offering the other text.

# Dependencies
- `item_560_core_stores_the_drafts`: S6a, not built yet.
- Slices A5, A6 and A7 of the action states plan (Desk, chat and butler, the other screens): approved, not filed in Logics yet. Open.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
