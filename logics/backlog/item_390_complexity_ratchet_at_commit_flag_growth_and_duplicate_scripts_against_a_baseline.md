## item_390_complexity_ratchet_at_commit_flag_growth_and_duplicate_scripts_against_a_baseline - Complexity ratchet at commit: flag growth and duplicate scripts against a baseline
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 80
> Confidence: 75
> Progress: 0%
> Complexity: Medium
> Theme: quality
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A no-model check at commit time that keeps engine complexity flat or falling. It flags net growth against a recorded baseline and new bin/ scripts or functions that look like ones already there; raising the baseline needs a written reason. Idea taken from the third-party "ratchet" skill (not installed: source repo 404, licence unclear, global npm hook).
- Keywords: ratchet, complexity, baseline, duplicate, precommit, review ledger
- Use when: agents add scripts, helpers or dependencies to cr-0w
- Skip when: work repos (they keep their own hooks)

# Problem
- Agent sessions grow cr-0w faster than anyone reviews it. The common miss is a new script or helper that rebuilds one already in bin/ or a lib, and nothing at commit time notices.
- Each repeat should cost fewer tokens; an unchecked engine does the opposite.

# Scope
- In:
  - `bin/crow-ratchet`: reads the staged diff, compares to `local/state/ratchet/baseline.json` (files, bin/ scripts, deps in requirements/package files, total engine lines)
  - findings: new file, new dependency, net added lines over a budget per commit, new bin/ script or top-level function whose name or docstring is close to an existing one (cheap token overlap, no model)
  - modes in local config: advise (default, prints findings) and strict (refuses the commit on a new dependency or a near duplicate)
  - `crow-ratchet accept --reason "..."` raises the baseline and logs the reason as JSONL in local/state/ratchet/
  - called from the existing pre-commit hook (bin/crow-precommit-check), after the deny-list check
  - findings that recur become patterns in local/reviews/cr-0w.md so the review skill and mr gate apply them
  - generic engine code; budgets and mode in local/
- Out:
  - a PostToolUse hook on every edit (too noisy for docs and Logics)
  - work repos and other personal repos (later, per repo, if it proves useful)
  - installing the third-party skill

# Acceptance criteria
- AC1: committing a new bin/ script whose name or docstring overlaps an existing one prints a finding naming the existing script
- AC2: a new dependency or growth over budget prints a finding; strict mode refuses the commit
- AC3: `crow-ratchet accept --reason` raises the baseline and records the reason
- AC4: Logics, Markdown and vault-only commits pass silently
- AC5: tests cover the duplicate detector, budget and accept; the hook adds under 1 s on a normal commit

# AC Traceability
- AC1 -> This backlog slice. Proof: AC1: committing a new bin/ script whose name or docstring overlaps an existing one prints a finding naming the existing script
- AC2 -> This backlog slice. Proof: AC2: a new dependency or growth over budget prints a finding; strict mode refuses the commit
- AC3 -> This backlog slice. Proof: AC3: crow-ratchet accept --reason raises the baseline and records the reason
- AC4 -> This backlog slice. Proof: AC4: Logics, Markdown and vault-only commits pass silently
- AC5 -> This backlog slice. Proof: AC5: tests cover the duplicate detector, budget and accept; the hook adds under 1 s on a normal commit

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

