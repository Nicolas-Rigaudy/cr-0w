## item_535_intake_sources_file_items_on_the_roadmap - Intake sources file items on the roadmap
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
- Summary: Each source writes an item with its origin, trusted ones straight to the belt.
- Keywords: intake, source, ideas, CI, retro, github, tool updates
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- Follow-ups from CI, retros, reviews and tool updates depend on someone noticing them.

# Scope
- In:
  - Sources: Nest project ideas, tool updates, unlanded branches, Logics follow-ups, retro, CI, review threads, credential watch, Jira sprint, GitHub issues and PRs on public repos.
  - Trusted sources go to the belt: red CI on a personal main, a retro fix marked safe, a tool update marked `mech`. The rest is one batched Inbox ask a day.
  - No duplicate item for one source reference.
- Out:
  - Any reply, label or merge on GitHub without the owner OK on the exact text.
  - Learnings (`item_359` to `item_362`): they feed it later.

# Acceptance criteria
- AC1: Each source files one item with its `source`, once.
- AC2: An untrusted source never reaches the belt without the owner.
- AC3: A Nest idea reaches the next groomer pass.

# AC Traceability
- AC1 -> this item. Proof: tests.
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
- Priority: Medium
- Rationale: Queue flow step 10 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.
- Split it per source when it is picked up. Ideas first.
- The note does not list Nest ideas as a source. The owner confirmed on 22/12 that they go through the groomer.

# Dependencies
- `item_534_daily_project_roadmap_groomer`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
