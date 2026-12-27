## item_233_afk_quota_scheduler_report_languages_and_summary_schema - AFK quota scheduler, report languages and summary schema
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 85
> Confidence: 80
> Progress: 90%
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
- req_064_paul_s_feedback_and_a_modular_public_crow-AC -> This backlog slice. Proof: AC2 and AC3 below.
- AC2 -> this item. Proof: `test_french_report_keeps_its_sections` (`crow-runs report` returns the whole French report) and `test_titles_from_crow_yaml_add_to_the_defaults`.
- AC3 -> this item. Proof: `test_check_names_the_bad_key` (`crow-afk-summary check` exits 1 and names `q`) and `TestAfkDecisionWithoutQNamesTheKey` (the Inbox row names it).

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
| 2026-12-27T10:50:57.855666+00:00 | cdx | c354a67cf00342f4ae91397670ad7ec8 | autopilot-item_233_afk_quota_scheduler_report_languages_and_summary_schema | succeeded |  |  |

# Notes
- Branch: `mission/item-233-autopilot`, not on main yet. Left: land it and restart core.
- `crow-afk-page` was retired by `item_532_queue_log_and_one_report` before this build. AC2 is met in `crow-runs report`, the reader that still looked for an English title.
- The title map is `modules.core.report_headings` in `crow.yaml`, next to `pending_sections`: the loader takes flat keys inside a brick and refuses a top-level `reports`. Only the `shipped` title is read today.
- The summary schema is `logics/specs/script_contract/schemas/afk_summary.schema.json`. `start` and `end` need a UTC offset; `end` may be absent while the queue runs. The summary of 2026-11-25 has no offset and fails the check.
- Core keeps a decision without `q` as an Inbox row naming the missing key: an error there would stop the whole Inbox.
- Skipped: feeding report decisions to the Inbox, already built by `item_353_afk_decisions_as_to_answer_rows_in_the_nest_inbox`.

# Decision framing
- Owner 2026-11-25 (req_067): the launcher runs inside the core tick (item_250), not as a separate crow queue run loop, so the queue moves with no hub session. Landing moves to item_275.
