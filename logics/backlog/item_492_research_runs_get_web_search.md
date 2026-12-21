## item_492_research_runs_get_web_search - Research runs get web search and fetch, scrubbed, no MCP
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 85%
> Confidence: 80%
> Progress: 0%
> Complexity: Medium
> Theme: workflow
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Give the research kind WebSearch and WebFetch with a scrubbed environment, no MCP, and writes only to its vault doc and mission folder. Build, review and every other kind keep no web.
- Keywords: research, WebSearch, WebFetch, network, scrub env, lethal trifecta, risky-actions, MCP, sandbox
- Use when: changing what a research run may reach.
- Skip when: web access for any other kind.

# Problem
- The research kind runs in the review sandbox: Read, Grep, Glob, read-only bash, no MCP, no WebSearch. `share/risky-actions.json` denies WebFetch for every run. Research missions cannot search the web (owner comment on the third queue flow pass).
- req_030 turned WebFetch off because it runs outside the bwrap sandbox. A run with web and secrets can leak them.

# Scope
- In:
  - Research kind file: `tools: [Read, Grep, Glob, WebSearch, WebFetch, TodoWrite]`, `network: web`, `mcp: []`, write roots the mission folder and its vault doc only.
  - Risky list: WebFetch stays denied for every kind whose network is not `web`. The deny moves from the global list to the kind check in the loader.
  - Scrubbed environment for `network: web` runs: cdx scrub-env (or the crow equivalent) drops tokens and credentials; `ENABLE_CLAUDEAI_MCP_SERVERS=false` stays. Check the known scrub-env trap on headless runs (works with `--allowedTools` and socat, tested 2026-10-29).
  - Research skill and brief say to cite each web source with its URL in the report.
  - A test that a `network: web` kind with an MCP server or a secret env var fails to load.
- Out:
  - Web for build, review, plan or design.
  - An outbound URL filter.

# Acceptance criteria
- AC1: A scratch research mission searches the web and cites at least one fetched URL in its report (runbooks/mission-e2e-scratch.md).
- AC2: The same run's environment holds no `GH_TOKEN`, `GITLAB_TOKEN`, AWS or cdx token (env dump in the item).
- AC3: A build run still has WebFetch denied (crow-runs settings dump).
- AC4: The load test for web plus MCP or secrets passes; merged to main.

# AC Traceability
- request-AC2 -> AC1, AC2, AC3, AC4. Proof: research with web, no secrets.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_090_work_kinds_rework`
- Primary task(s): (none yet)
- Depends on `item_490_kind_files_carry_tools_and_run_rules`.
- Related: `req_030_spike_mission_safety_and_sandbox` (why WebFetch was turned off).

# Priority
- Priority: Medium
- Rationale: Queue flow step 2 or the kinds section of the same note.

# Notes
- Read `local/owner-prefs.md` first.
- Owner decision 2026-12-21 (queue flow open choice 5): research runs get WebSearch and WebFetch, scrubbed, no MCP.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
