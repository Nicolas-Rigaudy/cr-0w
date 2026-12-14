## item_449_sessions_started_from_nest_are_registered_as_children - Sessions started from Nest are registered as children
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 60
> Confidence: 55
> Progress: 0%
> Complexity: small
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: a session started by butler's `session_new` never shows up in the children registry, so `child_send` cannot message it and the supervisor does not watch it.
- Keywords: session_new, children registry, child_send, crow-children, butler, Nest
- Use when: changing how core's session_new launches a session or how crow-children registers one.
- Skip when: hand-offs from `crow handoff` (already registered).

# Problem
- 2026-12-14: butler started three cr-0w sessions on rk1 with `session_new` (tmux crow-cr-0w-rk1-095859, -105847, -105858). Nest showed them on Desk, but `children` (registry updated_at 08:53) listed none of them, live 0. The owner asked butler to tell the item_421 session that the AC6 check failed. Butler had no id for `child_send` and the owner had to paste the message by hand.

# Scope
- In:
  - `session_new` registers the session in the children registry with id, project, account, task (the prompt), end state when given, parent butler, live state.
  - `child_send` reaches it; the supervisor sees it like a `crow handoff` child.
  - The Desk session row and the children entry share an id, so butler can match "the picked session" to a child.
- Out:
  - Butler permission prompts (item_421).
  - Queue behaviour behind a busy checkout (item_437).

# Acceptance criteria
- AC1: A session started with `session_new` appears in `children` with live true within a few seconds.
- AC2: `child_send` to that id lands in the session as a butler-labelled agent message.
- AC3: When the session ends, its children entry turns to ended.
- AC4: The Nest picked tag for a session carries the id `child_send` takes.

# Links
- Related: `item_421_butler_acts_on_the_owner_s_typed_order_without_an_allow_tap`, `item_436_child_reports_go_to_the_supervisor_and_sessions_are_titled_by_task`
