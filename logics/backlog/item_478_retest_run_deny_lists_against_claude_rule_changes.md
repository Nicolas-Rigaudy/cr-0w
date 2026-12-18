## item_478_retest_run_deny_lists_against_claude_rule_changes - Retest background-run deny lists against Claude Code rule changes
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Low
> Theme: tooling
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Claude Code and rtk changed how allow and deny rules parse and match. The background-run lists were never retested.
- Keywords: deny rules, allowedTools, disallowedTools, run sandbox, warnings, rtk permissions, background runs, category robustness-security
- Use when: changing run kind flags or the run sandbox settings.
- Skip when: the autonomy policy itself.

# Problem
- Claude Code 2.1.323 warns on Bash allow rules with `*` in a variable value. 2.1.326 warns on incomplete `--allowedTools` and `--disallowedTools` values and changes `cp` under an `Edit` deny. 2.1.327 fixes deny rules with parentheses. 2.1.337 accepts old tool names and a bare `*` again.
- rtk 1.3.0 keeps a deny or ask rule across a line continuation.
- The proposals to retest them (reports of 2026-11-16, 11-23 and 11-30) stayed open. A rule that changed meaning can open or block a background run silently.

# Scope
- In:
  - S1 Start each run kind's flags (`crow_lib.run_flags`, `local/state/run-sandbox/*.json`) once on Claude Code 2.1.352 and collect startup warnings. Fix every flagged rule.
  - S2 Add cases to `tests/test_crow_run_sandbox.py` or `tests/test_crow_headless_flags.py`: parentheses in a deny, `cp` into a denied folder, a `VAR=*` allow, a denied command split by a line continuation.
  - S3 Note the result in runbooks/dispatch-background-runs.md.
- Out:
  - Changing which tools a kind may use.

# Acceptance criteria
- AC1: No run kind prints a rule warning at start.
- AC2: The new test cases pass, and fail when the rule is removed.
- AC3: The runbook names the Claude Code and rtk versions checked.

# AC Traceability
- AC1 -> S1. Proof: captured start output per kind in Notes.
- AC2 -> S2. Proof: pytest.
- AC3 -> S3. Proof: runbook diff.
- request-AC3 -> this item. Proof: AC1 to AC3.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_089_adopt_tool_updates_nov_dec_2026`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Category: robustness-security
- Size: S
- Rationale: Deny lists are the guard for unattended runs.

# Notes
- Source: vault CR-0W/Tool updates/2026-11-16 (Claude Code 2.1.323), 2026-11-23 (2.1.326, 2.1.327), 2026-11-30 (rtk 1.3.0), 2026-12-07 (2.1.337).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
