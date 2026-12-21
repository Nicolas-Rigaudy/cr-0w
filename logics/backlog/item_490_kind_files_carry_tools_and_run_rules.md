## item_490_kind_files_carry_tools_and_run_rules - Kind files carry tools, bash, MCP, network and preamble, read by both loaders
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 80%
> Progress: 0%
> Complexity: High
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Extend the mission kind yaml schema with the run fields that live in Python today (tools, bash prefixes, MCP servers, network, isolate, checkout, call cap, preamble) and make crow_lib and crow-core read them from the same files.
- Keywords: kind yaml, schema, tools, bash allowlist, mcp, network, preamble, RUN_SANDBOX, RUN_KINDS, crow_lib, KindDirs
- Use when: changing what a kind may run or which model and budget it gets.
- Skip when: moving the dispatch kinds themselves (item_491), research web access (item_492).

# Problem
- A run's tools come from `RUN_SANDBOX` in `bin/crow_lib.py`, its model, effort, budget and caps from `RUN_KINDS`, and a mission's model and budget from its kind yaml in `logics/specs/req_037_run_contract/kinds/`. Three tables describe the same runs.
- `dispatchFor` in `tools/crow-core/internal/mission/tick.go` maps a mission kind to a crow-runs kind (`task` or `review`), so a mission kind cannot pick its own tools.
- Every run carries the same long footer (`RUN_FOOTER`), whatever its kind.

# Scope
- In:
  - Schema: new optional block `run:` in the kind yaml with `tools`, `bash` (prefix list, named groups such as `git_read`, `shell_read`, `forge_read` resolved by the loader), `mcp` (server names), `network` (none, web), `isolate` (rw, ro, none), `checkout` (own, shared), `call_cap`, `preamble` (short text or file).
  - Kind files move from `logics/specs/req_037_run_contract/kinds/` to an engine folder (`share/kinds/`), with `local/kinds/` as the private override folder `KindDirs` already reads (item_117). The specs folder keeps a pointer.
  - Go: `contract.Kind` gains the `run` block and its validation (item_104 loader); `crow core contract check` validates kind files.
  - Python: a `kinds.py` loader in `bin/` reads the same files, resolves the named bash groups and returns what `sandbox_settings` and `run_flags` use today. One shared fixture checks both loaders return the same tools for every kind.
  - `dispatchFor` passes the mission kind name to crow-runs; crow-runs looks it up in the kind files.
  - The preamble replaces `RUN_FOOTER` per kind: research and plan get the short contract lines, build keeps the budget and test lines.
- Out:
  - Moving the crow-runs kinds and deleting `RUN_SANDBOX` (item_491).
  - Web access for research (item_492).
  - Budget by depth (item_493).

# Acceptance criteria
- AC1: Every mission kind yaml loads in Go and Python with a `run` block; a malformed block fails `crow core contract check` with the field name.
- AC2: A fixture test shows the Go and Python loaders return the same tools, bash prefixes and MCP list for every kind.
- AC3: A mission started from each kind gets the tools its file lists (crow-runs dry run shows the settings).
- AC4: The preamble printed in a research brief is the research kind's, shorter than today's footer (character count before and after in the item).
- AC5: Python and crow-core tests pass; merged to main.

# AC Traceability
- request-AC1 -> AC1, AC2, AC3, AC4. Proof: one source for tools and preamble.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_090_work_kinds_rework`
- Primary task(s): (none yet)
- Related: `item_104_load_and_validate_mission_kind_files` (done, the Go loader), `item_117_mission_kind_private_overrides_in_local` (draft, override folder), `item_077_sandboxed_background_runs` (done, tools per kind).

# Priority
- Priority: High
- Rationale: First step: items 491 to 493 build on it.

# Notes
- Read `local/owner-prefs.md` first.
- Check the cut in token load per kind with `crow-usage --json` cost split (item_072) on one run before and after.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
