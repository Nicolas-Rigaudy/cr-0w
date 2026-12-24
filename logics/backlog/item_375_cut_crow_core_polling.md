## item_375_cut_crow_core_polling - Cut crow-core background polling
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 95%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-24 13:10:00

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
- 2026-12-24: built on branch `mission/item-375-autopilot`, not merged. The item closes once the branch is on main.

## Before and after (2026-12-24)
Method: `TestScriptStarts` runs core's real loops on a scratch home. Stub scripts take the wall time measured on the real ones. CPU is starts times the measured cost of each script. 75 s per case, cold start included.

| Case | Before: starts/h | After: starts/h | Before: CPU s/h | After: CPU s/h |
| --- | --- | --- | --- | --- |
| Nest open, a run under way | 3,744 | 1,680 (-55%) | 3,941 | 2,786 (-29%) |
| Idle, startup pass included | 696 | 360 | 1,603 | 727 |
| Idle, the 5 min 5 s after the startup pass | not measured | 0 | not measured | 0 |

- The idle "before" case had a running mission in its test data, the "after" case has none. The zero in the last row is the proof for AC1.
- Live core before the change, no client seen, background runs active (480 s sample): 570 starts/h, 1,320 CPU s/h. The live core still runs the old code. Measure it again after landing with `tools/crow-core/scripts/script-starts.py <core pid> 480`.
- Deck open was not measured. By its schedule it started `crow-runs json` and `crow-sessions list` every 2 s; it now starts them every 10 s.

## What changed
- A tick starts no script when no client read core in the last 2 min, no work is in progress and no watched state file moved (`tick_gate.go`).
- The callers of one tick share one dispatch read. The phone pass reads prompts when their files move, and dispatch only when its files move, for a session it does not know or while a codex session is live.
- TTLs: runs and sessions 20 s, sooner when a watched file moves. With the script time the data is about 24 s old at most by calculation. The other values are in `runbooks/core-service.md`. Periods of 60 s and more double on battery.
- A failing script is not retried in a tight loop: the registry waits its TTL, prompts 1 min, and one tick shares a failed dispatch read. A moved watched file retries sooner (landing review f59d50f2).

## Limits and skipped parts
- AC1 holds when nothing is going on. A session or run at work, a queue entry a tick can act on now (a due start, a launch waiting for room) or a landing under way keeps the 2 min tick, so autopilot works while the owner is away.
- A failed queue entry, a start not yet due and an AFK job row do not keep the tick. A start runs within 2 min of its due time.
- With no client open, the report sent when the queue stops can arrive up to 30 min late.
- A full pass still runs every 30 min as a safety net for a missed change. It starts scripts once.
- With no client open, a new follow-up row can reach the phone up to 30 min late. It was 1 min.
- `cdx runs --json` callers: `bin/crow-runs` (finished rows, 8 s cache, and `--running`), `bin/crow_children.py`, `crow-gather`, `crow-item-cost`, `crow-review-run`, `crow-afk-page`, `crow-night-page`. Core reaches it through `crow-runs json` and `crow-children json`.
- Skipped: moving those callers to `cdx serve` and `cdx call`. It changes the scripts and needs a running cdx service.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-24T12:06:48.967732+00:00 | cdx | 832f9688a9284fb58739a0af3e8adcd0 | autopilot-item_375_cut_crow_core_polling | succeeded |  |  |

