## item_473_work_scope_for_hub_work_sessions - Hub sessions doing work tasks pick accounts by work scope
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 80%
> Progress: 0%
> Complexity: Low
> Theme: agents
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A session opened in cr-0w for work (weekly slides, daily, mgmt weekly, MR reviews) takes the registry scope of cr-0w (personal), so the account pick applies personal floors and refuses.
- Keywords: scope, account pick, crow-accounts, handoff, weekly, work scope
- Use when: changing account picking for hub-launched sessions or rituals.
- Skip when: repo sessions, whose scope comes from their own registry entry.

# Problem
- Case 2026-12-17: the S51 weekly slides session (`crow handoff cr-0w`) was refused: "the main account: 13% left, under the 40% minimum for scope personal". The weekly slides are work. Under work scope the main account is rank 1 with a 10% floor, so it would have started.
- bin/crow passes the scope from the registry entry only (`crow-accounts pick --scope`). cr-0w is `scope: personal`.

# Scope
- In:
  - S1 `crow handoff`, `crow term`, `crow dispatch`, session_new and mission_new take an optional scope (work | personal | hub) that overrides the registry scope for the account pick.
  - S2 Work rituals and skills launched from the hub (weekly, daily, mgmt-weekly, review, review-threads, an ask answer relaunch) pass scope work.
  - S3 The refusal message names the scope it used and where it came from (registry or override).
- Out:
  - Changing the floors in local/accounts.yaml.

# Acceptance criteria
- AC1: `crow handoff cr-0w --scope work ...` with the main account at 13% week starts on the main account.
- AC2: A weekly or daily session started from the hub, Nest or core picks by work scope without a flag.
- AC3: A refusal reads "scope work (override)" or "scope personal (registry)".

# AC Traceability
- AC1 -> S1. Proof: crow-accounts pick test with --scope override.
- AC2 -> S2. Proof: live start of the weekly from Nest.
- AC3 -> S3. Proof: refusal text test.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (none, owner remark in the hub on 2026-12-17)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: A false quota refusal blocked a work ritual and cost a round trip with the owner.

# Notes
- 2026-12-17: owner: "it's not personal scope, it's literally my work weekly slides". Sibling of item_470 S4 (answer relaunch).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
