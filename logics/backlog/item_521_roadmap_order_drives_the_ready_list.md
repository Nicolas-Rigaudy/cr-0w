## item_521_roadmap_order_drives_the_ready_list - Roadmap order drives the Ready list
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 80%
> Progress: 0%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Point the registry at the live roadmap and make crow-ready follow its order.
- Keywords: roadmap, crow-ready, registry, order
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- The registry still names road_002 for cr-0w while road_003 is the live roadmap. New requests are placed in the wrong file.
- Only the autopilot gate reads roadmap order. `crow-ready` does not.

# Scope
- In:
  - One roadmap per project in `local/projects.yaml`: road_003 for cr-0w, with the open items of road_002 moved over.
  - `crow-ready` lists items in roadmap order, unplaced ones last.
  - Draft of the upstream Logics issue for a roadmap-ordered Ready list.
- Out:
  - Posting the upstream issue without the owner OK on its text.

# Acceptance criteria
- AC1: The registry names road_003 and no open item is left only in road_002.
- AC2: `crow-ready` and the autopilot plan print the same order.
- AC3: The upstream draft is in the vault for the owner.

# AC Traceability
- AC1 -> this item. Proof: lint and a diff of refs.
- AC2 -> this item. Proof: test.
- AC3 -> this item. Proof: note path.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_093_queue_flow_one_code_queue_and_a_daily_groomer`
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Queue flow step 1 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.

# Dependencies
- (none)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
