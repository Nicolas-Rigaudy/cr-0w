## item_538_vault_audit_cleanup_list_and_findability_plan - Vault audit: cleanup list and findability plan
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
- Summary: Read-only audit of the vault, with moves proposed to the vault Claude.
- Keywords: vault, audit, stale, inbox, findability, obsidian
- Use when: building this part of the queue flow.
- Skip when: the change is only a Nest screen.

# Problem
- The vault has stale pages and weak links, and overlaps with crow's own notes.

# Scope
- In:
  - Read the section "The vault" of the note first.
  - List of stale, duplicate and orphan notes with a proposed move for each.
  - Plan for capture and findability: new notes land in `00 Inbox` with timestamp names and are triaged weekly.
- Out:
  - Moving, editing or deleting any note. The vault Claude does it after the owner OK.

# Acceptance criteria
- AC1: No vault file changes besides the report.
- AC2: Each proposed move names its note and reason.
- AC3: The report is in the Inbox.

# AC Traceability
- AC1 -> this item. Proof: file listing before and after.
- AC2 -> this item. Proof: report.
- AC3 -> this item. Proof: ask id.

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
- Rationale: Queue flow follow-up mission, outside the ten steps.

# Notes
- Source: vault `CR-0W/Research/2026-12-18 Queue flow research.md`. Read the sections that cover this part before building.
- Outside the ten steps. It needs no queue.

# Dependencies
- (none)

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
