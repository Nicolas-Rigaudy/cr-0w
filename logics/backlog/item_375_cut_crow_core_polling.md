## item_375_cut_crow_core_polling - Cut crow-core background polling
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-18 10:20:00

# AI Context
- Summary: crow-core refreshes ten deck sections by running bin/ scripts on short TTLs; each run starts a Python interpreter and costs 35-140% of a core for a moment, around the clock.
- Keywords: crow-core, polling, TTL, scripts, CPU, laptop, battery
- Use when: reducing idle CPU from crow-core or the deck sources.
- Skip when: changing what a section shows.

# Problem
- The laptop perf study (vault CR-0W/Research/laptop-perf/report.md, 04/12) found load average 4-5 at rest. Repeated Python starts from crow-runs, crow-registry and `cdx runs --json` are part of it.
- `tools/crow-core/serve_cmd.go` (`scripts`, `sources`) refetches each section on its TTL whether or not anyone is looking, and on battery the CPU is capped at 2.2 GHz.

# Scope
- In:
  - Measure first: per source, runs per hour and CPU seconds (idle Nest, Nest open, deck open).
  - Fetch on demand: no refresh while no client is connected; stale-while-revalidate on first request.
  - Longer TTLs on battery (AC online in /sys/class/power_supply), or a file-change trigger where the data comes from files (runs ledger, registry).
  - Same check for crow-deck's own exec polling (`tools/crow-deck/data.go`) and for who calls `cdx runs --json`.
- Out:
  - Rewriting the bin/ scripts in another language.
  - Changing section contents.

# Acceptance criteria
- AC1: With no Nest or deck client connected for 5 min, crow-core starts no bin/ script.
- AC2: With Nest open, script starts per hour drop by at least half versus the measured baseline, and the data shown stays as fresh as the screen needs (runs and sessions under 30 s).
- AC3: Before and after numbers (starts per hour, CPU seconds) are written in the item.

# AC Traceability
- AC1 -> idle test with ps sampling. Proof: zero script starts logged.
- AC2 -> baseline vs after counts. Proof: numbers in Notes.
- AC3 -> Notes section. Proof: table.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: `req_081_lower_crow_background_cpu`
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Owner asked for it 04/12; it frees CPU for everything on a capped laptop.

# Notes
- Owner picked fix G of the laptop perf report on 2026-12-04.
- 2026-12-18 (req_089, Tool updates reports): cdx 0.31.0 adds `cdx serve` plus `cdx call` (about 2 ms per call instead of 82 ms per CLI start) and cached incremental conversation reads. crow-core and crow-runs polling can use them instead of a CLI start per tick.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
