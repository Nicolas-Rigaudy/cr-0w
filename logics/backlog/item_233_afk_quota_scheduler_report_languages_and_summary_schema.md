## item_233_afk_quota_scheduler_report_languages_and_summary_schema - AFK quota scheduler, report languages and summary schema
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85
> Confidence: 80
> Progress: 0%
> Complexity: High
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-23 09:36:03

# AI Context
- Summary: Report section titles become configurable (French and English parsed), and the AFK summary JSON gets a documented schema checked on load.
- Keywords: afk, reports, language, schema
- Use when: changing crow-afk-page or the summary JSON.
- Skip when: the afk skill's question phase.

# Problem
- crow-afk-page only knows English headings; French reports lose their sections. The summary JSON KeyErrors without `end` tz and `q`.

# Scope
- In:
  - Heading map in config (`reports.headings`) with en and fr defaults; parser uses it.
  - JSON schema for the AFK summary in `logics/specs/script_contract`; load errors name the missing key.
  - Report decisions feed the Inbox `decision` kind.
- Out:
  - Launching queued jobs under account limits: `item_526_account_slots_owner_reserve_and_day_share` (limits) and the core tick (queue).
  - Merging job branches (stays a hub step).

# Acceptance criteria
- AC1: Moved to `item_526_account_slots_owner_reserve_and_day_share` with the launcher part.
- AC2: A French report renders its sections in crow-afk-page.
- AC3: A summary missing `q` fails with a message naming it.

# AC Traceability
- req_064_paul_s_feedback_and_a_modular_public_crow-AC -> This backlog slice. Proof: a French report renders its sections, and a summary missing `q` fails with a message naming it.

# Dependencies
- Paul's code item (permission, model flags).

# Links
- Request: req_064_paul_s_feedback_and_a_modular_public_crow.

# Priority
- Priority: Medium
- Rationale: French reports keep their sections, and a bad summary names its error.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Decision framing
- Owner 2026-11-25 (req_067): the launcher runs inside the core tick (item_250), not as a separate crow queue run loop, so the queue moves with no hub session. Landing moves to item_275.
