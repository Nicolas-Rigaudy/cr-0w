## req_080_manage_the_work_queue_from_the_nest_projects_board - Manage the work queue from the Nest Projects board
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 80%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.

# AI Context
- Summary: Turn the Nest Projects board into the place where the owner picks, queues and batches Logics work: every launchable item, its detail, Run now / Add to queue / Add to AFK batch, and the Usage page reachable from the nav.
- Keywords: nest, projects board, queue, afk batch, mission, logics viewer, item detail, roadmap, usage nav
- Use when: changing what the Projects board lists, how an item is started or queued, or the Logics reader in Nest.
- Skip when: the AFK runner itself (req_067), the project page layout (item_222).

# Needs
- The board shows only Ready backlog items, cut at 8 (`bin/crow-portfolio:210`, `Projects.tsx:114`). Drafts, tasks and anything past 8 never show.
- An item can only be started now (`--on-busy fail`). No way to queue it or add it to the AFK batch from Nest; missions are queueable only from the CLI or API, AFK jobs only from the afk skill.
- No item detail beyond the prompt in the start sheet. `logics-manager view` already has filters, a doc reader, a chain graph and status actions worth bringing over.
- The Usage page exists (`/usage`) but is not in the nav (`ui/icons.tsx:8`), so the owner cannot find it.

# Context
- Owner ask 2026-12-03: "no good system to manage my queue", board incomplete, only run now, no full Logics integration of roadmap and details, look at logics-viewer, usage panel not built.
- Viewer: npm package `@grifhinz/logics-manager`, server `logics_manager/viewer.py` (JSON API `/api/items`, `/api/doc`, `/api/chain-graph`), UI `clients/viewer/browser-host.js`. Import: items list with type/status/focus filters, doc reader with chain graph, status actions (promote, mark done). Skip: git, workshop, cdx, LAN, release (Nest has them or does not need them).
- Existing queues: missions (`POST /api/missions`, tick admits up to `CROW_MAX_RUNS`, Ops reorders) and the AFK batch (`local/state/afk/queue.md`, listed in Ops). Both stay the stores; this request adds entry points.

# Acceptance criteria
- AC1: Every launchable Logics item of a project (backlog and tasks, any open status) is listed on the board, filterable by type, status and focus, scrolling past 8.
- AC2: Clicking an item opens its detail: rendered doc, chain graph (request, backlog, tasks), status actions.
- AC3: Each item row has Run now, Add to queue and Add to AFK batch; queued items appear in the Ops mission queue and AFK items in the AFK batch tab.
- AC4: The project roadmap lanes and milestones in Nest link to the same item detail (item_222 page).
- AC5: Usage is one click from the nav on laptop and phone.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Companion docs
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- `tools/nest/src/screens/Projects.tsx`, `tools/nest/src/data/portfolio.ts`, `bin/crow-portfolio`
- `tools/crow-core/internal/api/items.go`, `internal/mission/queue.go`, `internal/api/queue.go`
- `tools/nest/src/ui/icons.tsx`, `tools/nest/src/screens/Usage.tsx`

# Backlog
- Execution order: item_372 (small, first), item_369, item_370, item_371, then item_222 (project page, already Ready) with the roadmap links.
- item_372_usage_page_in_the_nest_navigation
- item_369_projects_board_lists_every_launchable_logics_item_with_viewer_filters
- item_370_logics_item_detail_in_nest_with_reader_chain_graph_and_status_actions
- item_371_queue_a_logics_item_or_add_it_to_the_afk_batch_from_nest
- Related, not part of this request: req_067 (AFK queue runs itself; until it lands an AFK batch still needs a hub session to run), item_297 and item_296 (Ops AFK batch tab), item_251 (409 when slots are full), item_354 (doc viewer, reused by item_370).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
