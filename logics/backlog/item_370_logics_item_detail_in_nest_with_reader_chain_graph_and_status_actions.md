## item_370_logics_item_detail_in_nest_with_reader_chain_graph_and_status_actions - Logics item detail in Nest with reader, chain graph and status actions
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 80%
> Progress: 0%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Clicking a Logics item in Nest opens its detail: the doc rendered (reusing the item_354 reader), the chain graph request → backlog → tasks, its executions, and status actions (promote, mark done, change status) through logics-manager.
- Keywords: nest, item detail, logics doc reader, chain graph, promote, mark done, logics viewer
- Use when: building or changing the Logics item view in Nest.
- Skip when: inbox doc viewing (item_354), the list (item_369).

# Problem
- The only view of an item in Nest is its prompt in the start sheet. The owner reads docs in the terminal or the separate viewer.

# Scope
- In:
  - Core route `GET /api/items/{project}/{ref}` returning the doc markdown, header fields and chain (from `logics-manager flow show` and the doc's Links/Backlog sections; check whether `logics-manager` exposes the viewer's chain-graph data as JSON before writing a parser).
  - Core action `POST /api/items/{project}/{ref}/status` wrapping `logics-manager flow` status moves (promote, mark done, change status); refused on work projects' main branch rules if any apply.
  - Nest sheet or page: header (status, progress, complexity), rendered markdown, chain graph (clickable nodes), executions table, actions incl. the item_371 buttons.
- Out: editing doc text in Nest; the viewer's git, workshop, cdx, LAN, release panels.

# Acceptance criteria
- AC1: Opening item_222 shows its doc, its three requests in the chain and its status.
- AC2: Promoting a request or marking an item done from Nest changes the doc the same way the CLI does (git diff identical).
- AC3: tsc clean, Go and vitest green; laptop and phone shots.

# AC Traceability
- req_080-AC2 -> This backlog slice.

# Dependencies
- item_369 (list to click from). Reuses the item_354 markdown reader.

# Links
- Request: req_080_manage_the_work_queue_from_the_nest_projects_board

# Priority
- Priority: High
- Rationale: Choosing what to launch needs the item's content.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
