## item_440_ops_account_lanes - Ops account lanes with held work on them
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85%
> Confidence: 80%
> Progress: 100%
> Complexity: Medium
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Ops account lanes with held work on them.
- Keywords: nest, desk, ops, queue, accounts, design
- Use when: Building this slice of the Desk and Ops design.
- Skip when: Other work.

# Problem
- The owner cannot see per account state, quota left, reset or what waits on it (req_087 AC2).

# Scope
- In:
  - Ops timeline gets one lane per account (pick q7 B): state, % left for 5h and week, reset time, policy.
  - Held missions and queued work show as lanes on the account they wait for.
  - Mockup and notes: vault `CR-0W/Research/desk-ops-visibility/notes.md`.
- Out:
  - Edits outside this slice.

# Acceptance criteria
- AC1: Every account in local/accounts.yaml has a lane with 5h and week % left, reset time and policy.
- AC2: A held mission shows on its account lane with the reason.
- AC3: Zoom-checked screenshots on laptop and phone before showing the owner.

# AC Traceability
- request-AC2 -> This backlog slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_087_see_core_decisions_quota_blockers_and_a_fuller_queue
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Owner picks 2026-12-11 on the Desk and Ops design.

# Notes
- Dependencies: None.
- Landed on main 2026-12-15 in 58297a9. Nest-only: the accounts group sits first on the gundam day timeline and first in the phone Now tab. Tags OK, LOW, ASK, OUT, OFF from usage and policy; trailing text gives reset, policy and held count. A held mission sits on the account of its last usage-limit run, or as an unplaced HELD row.
- Shots (gundam dark, chat folded, zoom crops): vault CR-0W/Research/desk-ops-visibility/accounts/ via `node scripts/ops-accounts-shots.mjs <dir>`.
- Follow-up: core does not say which account a held mission waits on. The account comes from the last run with cause usage_limit.
