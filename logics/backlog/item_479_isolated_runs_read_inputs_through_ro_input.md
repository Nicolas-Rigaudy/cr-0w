## item_479_isolated_runs_read_inputs_through_ro_input - Isolated runs read their inputs through cdx --ro-input
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 75%
> Confidence: 70%
> Progress: 0%
> Complexity: Low
> Theme: tooling
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Isolated runs cannot read host inputs such as the vault or the registry. cdx 0.30.0 adds read-only inputs and isolated user toolchains.
- Keywords: ro-input, isolate-workspace, toolchains, isolation probe, read-only, background runs, category robustness-security
- Use when: changing isolated runs or the isolation probe.
- Skip when: workspace-write missions and their resume (item_160).

# Problem
- Kinds with `isolate` run in an isolated workspace. Host inputs they need (vault notes, local/projects.yaml, owner prefs) are not mounted.
- 2026-12-09: an isolated run failed with "Executable is outside the permitted toolchains: .../claude/versions/2.1.340" after a Claude Code update.
- cdx 0.30.0 adds `--ro-input NAME=PATH` and isolated user toolchains. 0.29.5 mounts tool folders read-only.

# Scope
- In:
  - S1 Check `--ro-input` semantics (isolated only or any run, where the path lands) with `bin/crow-isolation-probe`.
  - S2 Isolated kinds pass their inputs (owner prefs, registry, the vault folder they read) as `--ro-input`.
  - S3 Rerun the probe after a Claude Code update to confirm the toolchain error is gone. Drop any workaround it makes useless.
- Out:
  - Delivering version files out of an isolated mission (item_160).

# Acceptance criteria
- AC1: An isolated review run reads owner prefs and the registry and cannot write them.
- AC2: After a Claude Code update an isolated run starts without the toolchain error.

# AC Traceability
- AC1 -> S2. Proof: probe output in Notes.
- AC2 -> S3. Proof: probe run on the new version.
- request-AC3 -> this item. Proof: AC1 to AC2.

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
- Rationale: Read-only inputs by construction instead of by prompt.

# Notes
- Source: vault CR-0W/Tool updates/2026-12-07 (cdx 0.29.5) and 2026-12-18 cdx (0.30.0), adoption row 7.
- Draft until S1 confirms how `--ro-input` mounts.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
