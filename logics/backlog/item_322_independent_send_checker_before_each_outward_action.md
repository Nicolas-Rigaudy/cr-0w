## item_322_independent_send_checker_before_each_outward_action - Independent send checker before each outward action
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Before any outward action (post, reply, push, mail draft send), a separate small-model check reads the exact payload and target and flags wrong recipient, wrong repo or branch, secrets, tone or language mismatches; its verdict shows on the confirm sheet.
- Keywords: send, check, outward, confirm sheet, safety, secrets, language
- Use when: touching act/post paths in crow-review-run or Nest confirm sheets.
- Skip when: read-only runs.

# Problem
- The run that wrote the text is the only one that checked it. Dots runs a separate auto-review the agent cannot reach.

# Scope
- In:
  - A checker step in the act path with its own prompt and no tools; input: payload, target, owner prefs (French for work, no AI mention, prose rules).
  - Verdict ok or warn with reasons, shown on the confirm sheet and in `actions` warnings.
  - Secrets regex before the model; a hit blocks the action.
- Out:
  - Skipping the confirm sheet on an ok verdict.

# Acceptance criteria
- AC1: Every outward action shows a checker verdict on its confirm sheet.
- AC2: A payload with a secret is blocked; an English reply on a work MR or an AI mention gets a warn; tests cover both.

# AC Traceability
- req_074 AC2 -> this slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_074_dots_inspired_crow_reaches_the_owner_and_works_while_idle
- Primary task(s): (none yet)
- - Related: item_046_push_and_post_overlay_exact_text_one_ok_per_action

# Priority
- Priority: Medium
- Rationale: Catches prose-rule slips before they reach colleagues.

# Notes
- Inspired by the Dots auto-review checker.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

