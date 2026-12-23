## item_492_research_runs_get_web_search - Research runs get web search and fetch, scrubbed, no MCP
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 85%
> Confidence: 80%
> Progress: 90%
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

- Branch `mission/fix-research-web-search` holds the work, not on main yet (2026-12-23). Land it, do not build it again. Core needs a rebuild and restart after landing, for the brief to name the vault `Research` folder.
- WebSearch is now denied for the other kinds too. Before, only WebFetch was.
- A kind file has no env field: the secret check refuses a `network: web` kind with a `RUN_KEEP_ENV` entry (`crow_lib.check_web`).
- `--notes` opens only the vault `Research` folder for a web run, instead of the whole crow folder.

# Validation
- AC1 pass: scratch mission `20261223-research-e2e-web-1`, run `94f85c6b65e244a5b1e48ea6f66f4e55` (Sonnet low, $0.18). One WebSearch, one page fetched, https://go.dev/doc/devel/release cited in `report.v1.md`. Core closed it `done`. A write in the cwd was refused.
- AC2 pass: the run was started with fake `GH_TOKEN`, `GITLAB_TOKEN`, `AWS_SECRET_ACCESS_KEY`, `AWS_PROFILE` and `CDX_TOKEN`. Its process environment (55 names) held none of them and no fake value. Names matching TOKEN, SECRET, AWS, KEY, PASS, CRED, OAUTH or SSH_AUTH: only `CDX_TOKEN_PRICES`, a price table. `ENABLE_CLAUDEAI_MCP_SERVERS` is set.
- AC3 pass: dry-run settings of a build run, with and without the mission kind, deny `WebFetch` and `WebSearch`. `test_only_research_reaches_the_web` covers every shipped kind, `test_dispatch_kinds_have_no_web` every dispatch kind.
- AC4 part: `test_web_with_mcp_or_a_secret_fails_to_load` and the Go `TestCheckKindFileNamesField` pass. Merge to main is left.
- Open: cdx cannot price a run that used two models, so a run that fetched a page ends as `budget_unverifiable` and its USD cap is not enforced (runbooks/dispatch-background-runs.md).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-23T11:39:24.841195+00:00 | cdx | 98388effff4e4749937a4028f624958c | fix-research-web-search | succeeded |  |  |

