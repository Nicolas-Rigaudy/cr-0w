## req_081_lower_crow_background_cpu - Lower crow background CPU on the laptop
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence and linked backlog/task references when you edit this doc.

# AI Context
- Summary: crow's background refresh of deck sections keeps the laptop busy at rest; cut it without staler screens.
- Keywords: crow-core, polling, CPU, laptop, battery
- Use when: idle CPU or battery drain from crow.
- Skip when: deck content changes.

# Needs
- The laptop perf study (vault CR-0W/Research/laptop-perf/report.md, 2026-12-04) found load average 4-5 at rest. Repeated Python starts from crow-core's section refresh (crow-runs, crow-registry, `cdx runs --json`) are part of it.
- The owner picked this fix (G) on 2026-12-04.

# Context
- `tools/crow-core/serve_cmd.go` lists the polled scripts and their timeouts; TTLs come from config.
- The CPU is capped at 2.2 GHz on battery, so background work competes with Nest and WebGL pages.

# Acceptance criteria
- AC1: No script runs while no Nest or deck client is connected.
- AC2: Script starts per hour with Nest open drop by at least half, runs and sessions stay under 30 s old.
- AC3: Before and after numbers are recorded.

# Definition of Ready (DoR)
- [x] Problem statement is explicit and user impact is clear.
- [x] Scope boundaries (in/out) are explicit.
- [x] Acceptance criteria are testable.
- [x] Dependencies and known risks are listed.

# Companion docs
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)

# References
- `tools/crow-core/serve_cmd.go`
- `tools/crow-deck/data.go`

# Backlog
- `item_375_cut_crow_core_polling`

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

