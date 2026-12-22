## item_491_dispatch_kinds_become_kind_files - Dispatch kinds become kind files and RUN_SANDBOX retires
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 95%
> Confidence: 90%
> Progress: 90%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Owner: cr-0w
> Indicators reviewed: 2026-12-22 15:28:27

# AI Context
- Summary: Turn the crow-runs kinds (task, mech, review, retro, oneshot, ritual) into kind files, fold mech into build as a model choice, and delete RUN_SANDBOX and RUN_KINDS.
- Keywords: crow dispatch, run kind, task, mech, build, ritual, retro, oneshot, RUN_SANDBOX, RUN_KINDS, alias
- Use when: renaming or removing a dispatch kind.
- Skip when: the schema and loaders (item_490).

# Problem
- `crow dispatch --kind task|mech|review|retro|oneshot|ritual` reads `RUN_KINDS` and `RUN_SANDBOX`. `mech` copies the task sandbox with another model and budget.
- Mission kinds and dispatch kinds use different names for the same work: `task` runs build work, mission `review` and dispatch `review` differ in budget.

# Scope
- In:
  - Kind files for `ritual`, `retro` and `oneshot` with the tools, bash, model, budget and caps they have today.
  - `task` maps to `build`; `mech` maps to `build` with `--model sonnet` and the mech budget and call cap as a named profile in the build file. Old names keep working as aliases that print a hint, as `crow` does for old commands.
  - Dispatch `review` and mission `review` share one kind file.
  - `RUN_SANDBOX`, `RUN_KINDS` and `RUN_SANDBOX["mech"]` removed from `bin/crow_lib.py`; every caller reads the loader from item_490.
  - Update `runbooks/dispatch-background-runs.md`, `runbooks/agent-roles.md` and item_434's route line to the new names.
- Out:
  - Model comparison Sonnet vs Opus (item_434).
  - New kinds.

# Acceptance criteria
- AC1: `grep -nF -e RUN_SANDBOX -e RUN_KINDS bin tools` returns nothing.
- AC2: `crow dispatch --kind task` and `--kind mech` still start runs with the same tools, model and budget as before (settings diff before and after in the item).
- AC3: Each old kind name prints its new name once.
- AC4: Runbooks name the new kinds; tests pass; merged to main.

# AC Traceability
- request-AC1 -> AC1, AC2, AC3. Proof: RUN_SANDBOX gone, behaviour kept.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_090_work_kinds_rework`
- Primary task(s): (none yet)
- Depends on `item_490_kind_files_carry_tools_and_run_rules`.
- Related: `item_434_model_per_role_in_routing` (in progress, model per role).

# Priority
- Priority: Medium
- Rationale: Queue flow step 2 or the kinds section of the same note.

# Notes
- Read `local/owner-prefs.md` first.
- Ritual timers (`bin/crow-ritual`) and the retro batch must start unchanged: check one of each after the switch.

- 2026-12-22 built on branch `mission/item-491-dispatch-kinds` (not on main yet: stays In progress until it lands).
  - Kind files `retro`, `oneshot` and `ritual` have `scopes: []`: `crow mission new` refuses them.
  - `build.yaml` has two profiles. `dispatch` applies to every `crow dispatch` without `--profile`; `mech` is the old kind.
  - Ledger rows say `kind: build` and `profile: mech`. Older `task` and `mech` rows stay as written, restart under the
    new name, and count with build in the run footer's spend.
  - `CROW_BUILD_BUDGET`, `_TIMEOUT_MIN` and `_CALL_CAP` override build; `CROW_TASK_*` still works. `CROW_MECH_*` covers
    the mech profile.
- Where dispatch and mission differ on one kind file, each keeps what it had:
  - review: the budget is the same today ($10, 60 min, high effort), so the difference named in Problem is gone. The
    mission run gets the file's preamble, the dispatch run does not.
  - build: a mission runs at high effort, a dispatch at medium (the `dispatch` profile).

## Settings before and after (AC2)
Full settings per old kind (cdx flags, env, allow and deny rules, isolation, brief), printed before the change and after:
`diff` is empty for all six. The flags and settings files of the four rituals and the retro batch are also identical.
`tests/fixtures/dispatch_kinds.json` holds the before side and `tests/test_kinds.py` compares each old name with it.

| Old kind | New name | Model | Effort | Budget | Time | Call cap | Tools | Bash prefixes | Isolate | Diff |
|---|---|---|---|---|---|---|---|---|---|---|
| task | build | opus | medium | $25 | 120 min | 60 | 7 | 77 | rw | none |
| mech | build --profile mech | sonnet | medium | $8 | 60 min | 40 | 7 | 77 | rw | none |
| review | review | opus | high | $10 | 60 min | none | 4 | 43 | ro | none |
| retro | retro | sonnet | low | $2 | 45 min | none | 7 | 25 | none | none |
| oneshot | oneshot | sonnet | medium | $3 | 20 min | none | 7 | 31 | none | none |
| ritual | ritual | sonnet | medium | $3 | 20 min | none | 5 | 52 | none | none |

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-22T14:34:53.117901+00:00 | cdx | a2f4abd4dffe4bc4b3d31bb0c6804b9d | item-491 dispatch kinds become kind files | succeeded |  |  |

