## item_529_land_stage_reviews_repairs_and_prepares_work_mrs - Land stage: review, one fix round, work MR drafts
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
- Summary: Finished runs go through review and landing in code.
- Keywords: land, review, repair, merge, MR draft, land hook
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- `item_275` and `item_509` land finished personal branches. Review, the fix round and work repos still go through an agent or the owner.

# Scope
- In:
  - Review run, then one fix round when it finds something.
  - Personal repos: rebase, tests, fast-forward, push main, land hook. One branch per repo at a time.
  - Work repos: review report and MR draft to the Inbox. The owner OK pushes.
  - `crow land <branch>` for manual work.
  - The merge line for the supervisor leaves `runbooks/hub-events.md`.
- Out:
  - Any push or merge in a work repo without the owner.
  - What `item_275` and `item_509` already do.

# Acceptance criteria
- AC1: A personal item goes from finished run to main with no agent turn beyond review.
- AC2: A work item stops at an Inbox draft and nothing is pushed.
- AC3: A conflict or red test goes to repair, main stays green.

# AC Traceability
- AC1 -> this item. Proof: real run.
- AC2 -> this item. Proof: test.
- AC3 -> this item. Proof: test.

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
- Rationale: Queue flow step 6 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.

# Dependencies
- `item_509_land_works_on_a_finished_run_with_a_logics_item`
- `item_525_one_queue_file_with_manual_and_auto_entries`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
