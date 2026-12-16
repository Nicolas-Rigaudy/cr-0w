## item_029_trim_hub_start_context_and_fix_per_model_usage - Trim hub start context and fix per-model usage
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 90%
> Confidence: 85%
> Progress: 100%
> Complexity: Low
> Theme: Hub cost
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-10-29 17:16:27

# AI Context
- Summary: Measure the 31-50k start context of hub sessions and drop unused parts; fix crow-usage's per-model split that shows Haiku spend absent from transcripts.
- Keywords: trim, hub, start, context, fix, per, model, usage
- Use when: trimming hub settings/plugins or touching the by_model code in crow-usage.
- Skip when: project CLAUDE.md content.

# Problem
- Hub sessions start at 31-50k tokens; crow-usage shows Haiku spend that the transcripts do not contain.

# Scope
- In:
  - `bin/crow-cost-audit --days N --json`: the runbooks/cost-audit.md method as a script (dedup, context buckets, per-project, per-skill), used for the baseline and the re-measure
  - measure the start context by part, drop plugins/skills/MCP servers the hub never uses
  - fix the per-model split in crow-usage with a test
- Out:
  - changes to project CLAUDE.md content

# Acceptance criteria
- AC1: start context measured before and after in the runbook.
- AC2: per-model totals match a transcript recount within 2%.

# AC Traceability
- request-AC5 -> This backlog slice. Proof: AC1: start context measured before and after in the runbook.
- request-AC3 -> This backlog slice. Proof: AC2: per-model totals match a transcript recount within 2%.

# Progress notes (2026-11-04)
- `bin/crow-cost-audit` done with `tests/test_crow_cost_audit.py`.
- Per-model fix done: crow-usage `by_model` counts each model's own turns; `tests/test_crow_usage_by_model.py` recounts within 2% (AC2).
- AC1 before: baseline recorded in runbooks/cost-audit.md (hub start median 48.8k tokens, 42.6k on a plugin-light account). The after number waits for the owner to trim profile plugins or MCP servers (outside the repo).

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): `prod_003_crow_cost_and_reliability_pass`
- Architecture decision(s): (none yet)
- Request: `req_008_crow_cost_and_reliability_pass_batched_retros_script_gathers_session_names_account_choice`
- Primary task(s): `task_003_deliver_the_crow_cost_and_reliability_pass`

# Priority
- Priority: Low
- Rationale: Set by scaffold input or defaulted for grooming.

# Owner decisions 2026-11-05
- ui-ux-pro-max disabled in the main profile (unused).
- claude-hud kept: the status line is a separate node process outside the model context; the plugin only adds two command descriptions (setup, configure). Atlassian MCP kept (Jira is part of the workflow).
- Left: re-measure the start context with `bin/crow-cost-audit --days 3 --hub <hub path>` after a few sessions and record the after line. Per-session tool loading goes to its own request.

# Audit 2026-12-08
- Closed: shipped and in use. Evidence: bin/crow-cost-audit; tests/test_crow_cost_audit.py; tests/test_crow_usage_by_model.py (AC2); runbooks/cost-audit.md baseline 48.8k then 'Savers applied 2026-11-17' 33.7k to 30.0k (AC1). Gaps noted: Residual: owner-flagged 're-measure after trim' line; measures were headless vs interactive, not strictly comparable.

# Notes
- Task `task_003_deliver_the_crow_cost_and_reliability_pass` was finished via `logics-manager flow finish task` on 2026-12-16.
