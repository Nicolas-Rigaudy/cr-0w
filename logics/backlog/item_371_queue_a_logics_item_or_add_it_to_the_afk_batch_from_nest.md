## item_371_queue_a_logics_item_or_add_it_to_the_afk_batch_from_nest - Queue a Logics item or add it to the AFK batch from Nest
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
- Summary: Each Logics item row and detail gets three actions: Run now (today's start), Add to queue (a queued mission, admitted by the tick when a slot frees) and Add to AFK batch (a queue entry with `when: tonight`).
- Keywords: nest, queue, mission, afk batch, add to queue, run now, dispatch, start item
- Use when: changing how a Logics item is started, queued or batched from Nest.
- Skip when: running the AFK batch (req_067), the Ops queue views (item_296).

# Problem
- Only Run now exists (`screens/startItem.ts:44`, `--on-busy fail`). With slots full the owner gets a refusal and must come back later. Missions and AFK jobs can only be created from the CLI or the afk skill.

# Scope
- In:
  - Add to queue: core creates a mission from the item's prompt (`GET /api/items/{p}/{ref}/prompt`) via the existing mission store (`POST /api/missions`); the tick starts it when a slot frees. Shows in Ops queue with move/next/start-now.
  - Add to AFK batch: `POST /api/queue` with `ref` and `when: tonight` (item_525). The core tick starts it when the AFK window opens. Add to queue is the same call with `when: next`. The same item twice is a 409.
  - Choice of account and model follows the item_330 start sheet; defaults from the dispatch policy.
  - A row already queued or batched shows that state instead of the buttons.
- Out: the AFK runner (req_067 chain); reordering UI (Ops already has it).

# Acceptance criteria
- AC1: Add to queue on a Ready item creates one queued mission visible in Ops; with a free slot it starts on the next tick.
- AC2: Add to AFK batch creates a job the afk runbook runs unchanged; it appears in the Ops AFK list.
- AC3: Adding the same item twice is refused with a message.
- AC4: tsc clean, Go, vitest and pytest green; verified on the live Nest.

# AC Traceability
- req_080-AC3 -> This backlog slice.

# Dependencies
- item_369, item_370. Related: item_297 and item_296 (AFK batch data and tab), item_251 (409 refusal).

# Links
- Request: req_080_manage_the_work_queue_from_the_nest_projects_board

# Priority
- Priority: High
- Rationale: The owner has no way to line work up.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
