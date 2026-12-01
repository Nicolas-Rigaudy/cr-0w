## item_326_portfolio_data_for_every_project_in_one_script_and_core_section - Portfolio data for every project in one script and core section
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 85%
> Confidence: 80%
> Progress: 100%
> Complexity: High
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: `bin/crow-portfolio json` builds one card per active project (health, milestone, progress, target, lanes, ranked ready items, in flight, MRs, activity); core serves it as a section; the deck Projects tab reads it instead of its Go builder.
- Keywords: portfolio, projects, health, data, core, section, deck, ready, roadmap
- Use when: changing what the Projects page or deck Projects tab knows about a project.
- Skip when: page layout (item_328/329).

# Problem
- Project facts are spread over crow-registry, crow-ready, roadmap docs, threads and MRs; the deck builds its cards in Go (projects_data.go) so Nest would need a second copy.

# Scope
- In:
  - Script `bin/crow-portfolio json` with a schema in logics/specs/script_contract: per project name, scope, path, health {value, reason, pinned_until}, milestone {name, done, of, target, exit}, lanes {now, next, later} of requests with item counts, ready (ranked by roadmap order then request execution order, all of them, each with ref, title, request, doc path), in_flight (from item_307 when present), mrs counts, dirty/ahead, last activity, commits per day (30 days).
  - Health rule ported from the deck (late, at risk, on track, no date, idle/stale) plus owner pin: `crow-portfolio pin <project> <health> --reason ... ` stored in local/state, expires after 7 days.
  - Top strip data: counts per health, in flight, ready, blocked; nearest target.
  - Core section `portfolio` with the usual cache; deck projects_data.go reads the section (fixture tests kept).
- Out:
  - Jira and team roadmap for work projects (item_327 fills the same fields).

# Acceptance criteria
- AC1: `crow-portfolio json` validates against its schema and lists every registered active project; ready order equals the roadmap order.
- AC2: A pin shows on the card with its reason and drops after 7 days (test with a fixed clock).
- AC3: Deck Projects tab shows the same cards as before from the new data (golden/fixture tests green).
- AC4: Core `/api/state/portfolio` serves it; pytest and go test pass.

# AC Traceability
- req_075_nest_projects_page_portfolio_roadmap_and_start -> this slice. Proof: `crow-portfolio json` validates against its schema and lists every registered active project; ready order equals the roadmap order.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_075_nest_projects_page_portfolio_roadmap_and_start
- Primary task(s): (none yet)

# Dependencies
- item_324 order data (ready ranking falls back to request order without it).
- item_307 for in_flight (optional field until then).

# Priority
- Priority: High
- Rationale: owner asked 2026-12-01 to plan Projects and roadmap now, MRs on hold.

# Notes
- Planned 2026-12-01 in a hub session; build each item in a fresh session from this doc.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Outcome
- 2026-12-01: `bin/crow-portfolio json` extends the registry payload with health (pin aware), the current milestone (closed items out of the items it cites), Now/Next/Later lanes, ranked ready items, MR counts from the cache and last activity, plus a top `strip`. It lists every registered project with its status; the deck keeps filtering to active.
- AC1: schema `logics/specs/script_contract/schemas/portfolio.schema.json` + fixture; `tests/test_crow_portfolio.py` checks the ready order (roadmap mention, then request execution order, then Backlog list, then newest).
- AC2: `crow-portfolio pin <project> <health> --reason R` / `unpin`, stored in `<state>/portfolio-pins.json`, expires 7 days after it was set (fixed-clock test). The deck shows the pinned value and a "pinned" row with the reason.
- AC3: the deck fetches `crow-portfolio json`; `go test ./...` in tools/crow-deck green, plus a pin test.
- AC4: core section `portfolio` (TTL 300 s); `curl --unix-socket local/state/core.sock http://x/api/state/portfolio` returns the strip after the restart. pytest (51) and go test (core 352) green.
- cr-0w now carries `release.roadmap: road_002` in local/projects.yaml.
