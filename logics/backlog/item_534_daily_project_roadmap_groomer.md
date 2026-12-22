## item_534_daily_project_roadmap_groomer - Daily project roadmap groomer
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 80%
> Progress: 0%
> Complexity: High
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: One pass a day per project that moved keeps its roadmap true.
- Keywords: groomer, roadmap, daily, crow groom, gate, kind, ideas
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- Items stay unplaced, oversized or open after landing until the owner asks for a cleanup.
- The Project Ideas tab needs the pass to turn ideas into work.

# Scope
- In:
  - Skip check in code, no tokens: runs only when Logics, the owner's commits, an intake source or the Jira sprint moved. Valve state plays no part. `dormant`, `archived` and `external` projects are skipped.
  - Once a day at most, 18:30 proposed. Work projects on work days only. `crow groom <project>` and a Groom now route run it by hand.
  - The run reads only the diff since its stamp: places unplaced items, splits items over High, sets gate and kind, closes items landed on main, writes the roadmap diff to the report.
  - Placed items are never reordered without the owner OK in the Inbox.
  - Ideas: proposes an item, a request or "duplicate of X" for each new idea. The owner confirms.
  - Propose mode for a project with no roadmap: a draft to the Inbox, nothing written before the OK.
  - Repos with no Logics: sprint tickets placed on the belt, no repo file touched.
- Out:
  - The Open Threads reconcile (`item_451`): ideas do not go there.
  - The Ideas tab and the Groom a roadmap button: they follow their approved boards.

# Acceptance criteria
- AC1: A project where nothing moved starts no agent.
- AC2: A pass places, splits, gates and closes on a copy of cr-0w, and keeps the owner order.
- AC3: An idea becomes a proposal and nothing is filed before the owner confirms.
- AC4: A project with no roadmap gets one Inbox draft and no Logics write.

# AC Traceability
- AC1 -> this item. Proof: test.
- AC2 -> this item. Proof: diff.
- AC3 -> this item. Proof: test.
- AC4 -> this item. Proof: test.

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
- Rationale: Queue flow step 10 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.
- Listed as step 10, but it needs only the roadmap order and the item fields. It can move up if the Ideas tab needs it.

# Dependencies
- `item_521_roadmap_order_drives_the_ready_list`
- `item_524_gate_kind_and_source_fields_on_items`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
