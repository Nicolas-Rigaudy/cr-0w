## req_083_nest_answers_every_action_at_once - Nest answers every action at once
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85
> Confidence: 70
> Complexity: High
> Theme: General
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.
> Indicators reviewed: 2026-12-24 10:45:23

# AI Context
- Summary: Make Nest change on screen as soon as the owner acts, push changes from core instead of 5 s full polls, cache forge reads, and fix the vanishing page and duplicate session bugs.
- Keywords: nest, latency, optimistic, pending, polling, sse, cache, crow-mrs, sessions, stability
- Use when: a Nest button waits on the server before the page changes, a screen lags behind real state, data vanishes until reload.
- Skip when: render cost of the hero or rail head (item_249), core background CPU (item_375), visual design.

# Needs
Owner 2026-12-07: "the whole web app feels slow and sluggish", "pages don't change their state as soon as I do an action, there's always a delay", "a lot of buttons still appear when they shouldn't be clickable anymore", "duplicate bugs in session", "sometimes everything disappears and I have to reload".

# Findings (measured 2026-12-07)
- Every action waits for the server, then for a full refresh, before the page changes. Buttons stay live in between, so they look clickable after the click.
- Reads spawn a script per request in core. `crow-mrs show` re-reads the diff and threads from GitLab on every call: 2.9 s, against 0.1 s for the findings file it wraps.
- Nest polls every section every 5 s (`api.ts` poll 5000, `useData.ts`). `/api/state` answers 723 KB. A change made elsewhere shows up to 5 s late, and each poll re-renders screens whose data did not change (item_249 AC3).
- MR review was the worst case: each Accept waited about 3 s, and each comment had its own confirm sheet and wait. Fixed in 48d21db: decisions apply at once and save behind in order, one sheet sends the whole batch in the background with progress.

# Acceptance criteria
- AC1: Every Nest button that calls core changes the page within 100 ms of the click: the row moves or marks itself pending, the button shows its pending label and cannot be clicked twice. A refused call puts the row back and says why.
- AC2: A change in core (new inbox item, run state, session) reaches an open Nest page within 2 s without a full poll; the 5 s poll of every section is gone.
- AC3: Opening an MR review a second time, or after a decision, needs no forge call while the MR head is unchanged.
- AC4: The vanishing page and the duplicate sessions are reproduced, fixed, and covered by a regression test each.
- AC5: Before and after numbers (click to change, poll bytes per minute, MR review open time) are written in the items.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Scope
- In: a shared action hook for Nest buttons, a core event stream, a forge read cache in core, the two stability bugs.
- Out: hero and rail head rendering (item_249), core idle CPU (item_375, it shares the event stream), Inbox pick layout (req_082).
- Risk: the event stream touches core and every screen. Ship it behind the poll first, then drop the poll per section.
- Order: item A (actions) and item C (forge cache) first, they need nothing else. Item D (stability) next. Item B (events) last, with item_375.

# Companion docs
- Related request: `req_095_nest_shows_the_true_state_of_everything`, the state machines plan. It shares one execution order with the action states plan of this request.
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- `tools/nest/src/data/useData.ts`, `tools/nest/src/data/feed.ts`, `tools/nest/src/data/api.ts`
- `tools/nest/src/screens/MrsReview.tsx`
- `tools/crow-core/internal/api/review.go`, `tools/crow-core/serve_cmd.go`
- `bin/crow-mrs`

# Backlog
- `item_377_nest_buttons_answer_at_once_with_a_pending_state`
- `item_378_core_pushes_changes_to_nest_instead_of_polling`
- `item_379_core_caches_forge_reads_by_mr_head`
- `item_380_nest_vanishing_page_and_duplicate_sessions`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
