## item_321_crow_drafts_autonomy_rules_from_repeated_approvals - Crow drafts autonomy rules from repeated approvals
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
- Summary: When the owner approves the same kind of action several times, crow drafts an autonomy rule (action, scope, auto or notify) as an inbox item; accepting writes it to the dial, refusing remembers the no.
- Keywords: autonomy, rules, approvals, learning, policy, dial
- Use when: cutting repeated confirmations.
- Skip when: hard rules, which never become rules here.

# Problem
- Dots reviewers complain about too many confirmations. Crow logs every approval but never learns from it.

# Scope
- In:
  - Count approvals per action kind and scope from the inbox log; past a threshold (default 5 in 14 days, no refusal), draft one rule.
  - A rule checker refuses drafts that touch a hard rule or are broader than the approvals seen.
  - Accept writes the rule through the item_151 dial; refuse stores a no for that kind.
- Out:
  - Loosening work push, MR, merge, mail or Teams.

# Acceptance criteria
- AC1: Five approvals of one kind and scope produce one draft rule; a refused kind is not proposed again.
- AC2: A draft touching a hard rule is never produced; tests cover the checker.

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
- - Depends on: item_151_autonomy_dial_per_kind_and_mission_under_the_hard_rules

# Priority
- Priority: Medium
- Rationale: Each saved confirmation is a phone tap saved.

# Notes
- Inspired by Dots drafting custom rules with a rule checker.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

