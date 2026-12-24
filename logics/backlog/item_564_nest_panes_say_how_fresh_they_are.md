## item_564_nest_panes_say_how_fresh_they_are - Nest panes say how fresh they are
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
- Summary: Every pane loads alone, says how old its data is and never shows a failed read as empty.
- Keywords: nest, pane, stale, loading, error, reconnecting, restart, freshness
- Use when: a pane shows old, missing or failed data as current
- Skip when: render cost (item_249)

# Problem
- Inbox: A failed read looks like "Nothing to answer" or hides a plan's questions.
- Agenda, Projects, Reports, Usage: Old data shows no age.
- Everywhere: One slow section holds back the whole page.
- Everywhere: No sign of reconnecting or of a planned core restart.

# Scope
- In:
  - Each section shows when it arrives. A slow or failed one holds back its own pane only. Every read has a time limit.
  - All panes use one component for loading, empty, stale and error. It copies the line Desk already has: "Updating, runs as of 14:02".
  - The header shows reconnecting, core restarting or down. Core announces a planned restart before it stops.
- Out:
  - Render cost of the screens.
  - The speed of the run list: slice A8 of the action states plan.

# Acceptance criteria
- AC1: With one section blocked for 30 s, the other panes update within 2 s.
- AC2: No pane shows its empty text before a good read.
- AC3: Every pane whose last read failed shows the age of its data, Usage and account limits included.
- AC4: No raw error text shows on a page. It goes to the core log.

# Transitions to test
One test per transition. Go tests cover core, component tests cover Nest.

| Transition | Test |
|---|---|
| loading to ready, empty or error | One case each, for every section |
| ready or empty to stale | A failed read and a read past its limit. The last data stays |
| stale to ready or empty | The next good read removes the age |
| error to ready | Retry after a first failed read |
| live to reconnecting to live | The stream is cut and returns. The phone comes back from the background |
| live to core restarting to live | A planned restart |
| reconnecting or restarting to down | Core does not come back |
| down to live | Core returns, all panes refresh |

# AC Traceability
- request-AC3 -> This backlog slice. Proof: its acceptance criteria and transition tests.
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
- Related: `item_551_session_chats_open_while_the_run_list_is_slow`, `item_249_nest_feels_smooth_on_every_screen`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: A failed read that looks empty hides work that waits for the owner.

# Notes
- Source: vault `CR-0W/Research/2026-12-24 Nest state machines plan.md`, approved by the owner on 2026-12-24. Read sections 2 and 5 before building.
- Execution order: step 15, beside step 14 (section 4 of the plan).
- Files: `feed.ts`, `useData.ts`, `stream.ts`, `api.ts`, `internal/api/restart.go`, one shared pane state component, all screens.

# Dependencies
- `item_563_messages_and_chats_tell_the_truth`: S3, not built yet.
- `item_559_boards_for_the_look_of_the_nest_page_states`: board pick of the owner, open.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
