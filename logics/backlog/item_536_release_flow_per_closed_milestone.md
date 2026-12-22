## item_536_release_flow_per_closed_milestone - Release flow per closed milestone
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
- Summary: A closed milestone prepares its release and asks the owner.
- Keywords: release, milestone, github, tag, notes
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- `crow release propose` exists. Nothing calls it when a milestone closes.

# Scope
- In:
  - On a closed milestone of cr-0w or archeotech-shell: notes drafted from `crow release propose` and an Inbox row.
  - Tag and GitHub release on the owner OK.
- Out:
  - Work repos.
  - Publishing without the owner OK.

# Acceptance criteria
- AC1: A closed milestone creates one Inbox row with the notes.
- AC2: No tag or release exists before the OK.

# AC Traceability
- AC1 -> this item. Proof: test.
- AC2 -> this item. Proof: test.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_093_queue_flow_one_code_queue_and_a_daily_groomer`
- Primary task(s): (none yet)

# Priority
- Priority: Low
- Rationale: Queue flow step 10 of 10.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.

# Dependencies
- `item_534_daily_project_roadmap_groomer`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
