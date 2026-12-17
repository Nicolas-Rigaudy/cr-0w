## item_473_work_scope_for_hub_work_sessions - Hub sessions doing work tasks pick accounts by work scope
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95%
> Confidence: 90%
> Progress: 90%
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
- 2026-12-17: built S1 to S3 on branch `mission/item-473-work-scope` (not merged; item stays open until it lands on main).
  - S1: `--scope work|personal|hub` on `crow open/term/handoff` and `crow dispatch` (`crow-runs --scope`, kept on retry and requeue). Core: `session_new`, `dispatch_run`, `mission_new` take `scope`; POST /api/sessions and /api/dispatch pass `--scope`, 400 on an unknown scope. Mission scope `crow` maps to pick scope `hub` (and back for `mission_new`); the tick dispatches with the mission's scope.
  - S2: one rule in `crow_lib.launch_scope`: a session on the hub project (registry path = data home, or name `hub`) whose task or first prompt line names a work skill (`/weekly`, `weekly slides`, `skill review`, ...) picks by work scope. `crow-ritual` picks work for weekly, daily, mgmt-weekly, review, review-threads (a ritual's own `scope:` wins). `crow daily|weekly` oneshots pick by work scope.
  - S3: refusals and the "using" line read `scope work (override)`, `scope personal (registry)`, `scope work (work skill)`.
  - Picks: an override equal to the registry scope reads `registry`. Only the first non-empty prompt line is checked for a work skill, so long briefs that merely mention one do not flip the scope. Mission scope still sets the mission's default data class (existing behaviour).
  - Left out: the ask-answer relaunch path (item_470 S4 sibling) is not wired; it can pass `--scope` once it exists.
  - Tests: pytest full suite green after the change (16 test doubles needed getattr defaults); `go test ./...` in tools/crow-core green.
- 2026-12-17 driver pick: a core mission always passes its own scope as `--scope` (mission.go fills it from the project), so the work-skill rule does not apply to missions. A mission that needs work accounts sets `scope: work`. The ask-answer relaunch stays out of S2; a scheduled daily or weekly is refused when no work account has room, which keeps work quota rules strict.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-17T18:29:44.921234+00:00 | cdx | bd41b931d39e4b3b8ea967db85d91251 | item-473-work-scope | succeeded |  |  |

