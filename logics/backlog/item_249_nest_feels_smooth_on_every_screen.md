## item_249_nest_feels_smooth_on_every_screen - Nest feels smooth on every screen
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Gate: owner
> Understanding: 90%
> Confidence: 80%
> Progress: 75%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 10:10:47

# AI Context
- Summary: Measure and fix the lag on the laptop Desk and other screens, not only the Home hologram.
- Keywords: performance, lag, webgl, rail head, polling, re-render, nest
- Use when: Nest feels slow, scrolling or clicks lag.
- Skip when: the Home hologram look itself (item_176).

# Problem
- Owner 2026-11-18: the hero is laggy as known, and the Desk sessions and the rest also feel slow and not smooth.
- Lead suspect: since item_176 slice 2 the butler rail draws a WebGL head (src/hero/RailHead.tsx) on every non-Home laptop screen. It renders every 33-50 ms (AMBIENT_MS/IDLE_MS) for as long as the tab is visible, even when idle and even when the rail is folded. That is 20-30 GL frames per second on the main thread next to React.
- Second suspect: data polls (api.ts poll 5000, useConversation, useButler) re-render whole screens on each tick, even when the data did not change.
- Nothing is measured yet.

# Scope
- In:
  - Measure first: Chrome performance trace on the Desk and Home, 10 s idle and 10 s scrolling, with and without the rail head (a `?nohead` flag or a stubbed head). Note frame time, long tasks, scripting vs rendering. Save numbers in the item notes.
  - Rail head: stop the loop when idle (render on change only, short ambient bursts), stop it when the rail is folded or off screen (IntersectionObserver), cap it at a low rate off Home, or show a static frame. Pick from the trace.
  - Polling: skip setState when the payload is unchanged (compare a hash or the raw text), memoize heavy derived lists (work groups, ready rows) and rows (React.memo).
  - Check CSS cost (backdrop-filter, large shadows, animations on many rows) if the trace shows paint time.
- Out:
  - Hologram redesign. Phone and Fold beyond what the shared fixes give.

# Acceptance criteria
- AC1: Before/after trace numbers for Desk and Home are in the notes.
- AC2: An idle Desk spends under 5% main-thread time (no constant GL loop off Home when nothing changes).
- AC3: A poll with unchanged data causes no screen re-render (React profiler or a render counter test).
- AC4: Scrolling the Desk lists and clicking a session feel instant to the owner; vitest and shots pass.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.
- request-AC2 -> This backlog slice. Proof: promotable backlog item.
- request-AC3 -> This backlog slice. Proof: delivery chain includes a task-ready backlog item.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed
- Owner pick 2026-11-25: rail head idle motion D. Still frame at idle, blinks, nods, asks and face changes animate, plus a 2 s motion burst every 10-15 s.

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Owner feedback on the live app, 2026-11-18; lag hits every screen.

# Notes
- Generated locally by logics-manager.

## Measurements 2026-11-25
- Probe: `npm run perf -- 10` in tools/nest (scripts/nest-perf.mjs). Headless Chromium on the Intel Iris Xe GPU (ANGLE GL), 1440x900 dpr 2, fixtures, focused window, 10 s per run. "stub" refuses webgl2 so the head never starts (Home then draws its bake hero, so Home stub is not a fair baseline). Main busy = renderer main thread TaskDuration over wall time. All-process CPU = renderer + GPU + browser processes, where GL and raster work land.
- Scrolling: frame p50/p95 stayed at 16.7/16.8 ms and no long task showed on any screen, before or after. Headless scrolling does not reproduce the lag the owner feels.

Before (main at b96fbbf):

| Screen | Mode | Head | Main busy | Script | All-process CPU | GL draws |
| --- | --- | --- | --- | --- | --- | --- |
| Home | idle | hero | 16.8% | 15.6% | 28.2% | 289/s |
| Home | scroll | hero | 19.1% | 17.3% | 35.0% | 321/s |
| Desk | idle | on | 2.2% | 0.8% | 11.5% | 164/s |
| Desk | idle | stub | 0.2% | 0.0% | 4.0% | 0/s |
| Desk | scroll | on | 3.9% | 1.0% | 17.7% | 162/s |
| Desk | scroll | stub | 2.8% | 0.4% | 11.6% | 0/s |
| Ops | idle | on | 10.5% | 0.8% | 39.0% | 163/s |
| Ops | idle | stub | 8.6% | 0.0% | 31.5% | 0/s |
| Ops | scroll | on | 10.5% | 0.8% | 36.7% | 163/s |
| Inbox | scroll | on | 4.1% | 1.0% | 17.8% | 163/s |
| Inbox | scroll | stub | 3.1% | 0.4% | 12.6% | 0/s |

- Largest cause off Home: the Ops live hatch animated `background-position`, a full repaint every frame (31.5% CPU on an idle Ops with no head).
- Rail head: about +2% main thread and +7.5% all-process CPU on any laptop screen (9 GL passes per frame, about 18 fps while idle). It never stops while the window is focused: the idle head breathes, drifts and sways by design.
- Home: the hero costs 17-19% main thread, mostly script. Hologram look and cost belong to item_176.

After the hatch fix (c4c4fb0, transform on a pseudo-element; `npm run perf:hatch` finds 0 visibly different pixels, only edge anti-aliasing up to 13 levels at 1440 and none at 368):

| Screen | Mode | Head | Main busy | Script | All-process CPU | GL draws |
| --- | --- | --- | --- | --- | --- | --- |
| Ops | idle | on | 4.0% | 0.8% | 17.3% | 164/s |
| Ops | idle | stub | 1.3% | 0.0% | 13.9% | 0/s |
| Ops | scroll | on | 7.5% | 1.0% | 26.9% | 163/s |
| Ops | scroll | stub | 6.9% | 0.4% | 23.4% | 0/s |

- Desk, Inbox and Home are unchanged by this fix (same numbers as before).
- AC2 status: an idle Desk is at 0.2-2.2% main thread (under 5%), but the GL loop keeps running. Stopping it at idle freezes the breathing and sway: a look change, paused for the owner.
- AC3 (polls with unchanged data) not started: fixtures do not poll, it needs a render counter test over the api source.

## Run 2026-12-15: motion D and AC3 (ready to land)
- Branch `item-249-idle-render`, not merged. Commits: 59503f94 (rail head motion D), 1cae20ff (api polls keep the same data on an unchanged body), plus the commit that adds this note and `scripts/rail-head-strip.mjs`.
- Motion D (owner pick 2026-11-25): the rail head holds a still frame at idle. Blinks, nods, asks and face changes wake it. A 2 s eased motion burst runs every 10 to 15 s. The ambient clock (breathing, drift, sway, claw) only advances during a burst. Scan and flicker are off outside bursts. A held work pose no longer keeps the loop awake. RoamHead and the Home hero are unchanged.
- Fixed on the way: a blink's first frame did not count as busy, so a sleeping loop could miss the blink.
- Head shots in the vault: `Research/item-249/Rail head motion D.md`. Over 20 s at 0.5 s steps: before 39 of 40 frames moved at 158.8 draws/s, after 8 of 40 at 33.8 draws/s.
- Probes added: `scripts/idle-probe.mjs` (running CSS animations, GL draws, head state), `scripts/rail-head-strip.mjs` (head frames and contact sheet), `scripts/poll-render-check.mjs` (AC3). `nest-perf.mjs` now counts instanced draws and fires a focus event.

Idle Desk, `npm run perf -- 15 /desk`, two runs after motion D:

| Mode | Head | Main busy run 1 | Main busy run 2 |
| --- | --- | --- | --- |
| idle | on | 7.0% (66 draws/s) | 6.3% (0 draws/s, flaky start) |
| idle | stub | 5.6% | 6.3% |
| scroll | on | 6.9% | 7.1% |
| scroll | stub | 6.4% | 6.3% |

- The head now adds about 0.7% main thread at idle (was about 2.3% before motion D on this branch base, 10.1% on vs 7.8% stub).
- AC2 still open: the idle Desk without any head sits at 5.6-7.8%, against 0.2% on 2026-11-25. The cost comes from CSS animations added since: mx-lamp (x6), the rl-blink cursor, i.hatch, canvas.mx-live, reticle animations on span.lab, i.ln and b.cn, and the mrow.needs row. `node scripts/idle-probe.mjs /desk 12` lists them. Out of scope for this run.
- AC3: `node scripts/poll-render-check.mjs /desk,/inbox,/ 12 [etag]` serves the core contract fixtures on the api source and counts screen commits. Before the fix a 200 with the same body and no ETag re-rendered App, Shell, Desk and ButlerRail on every poll. A 304 never did. After the fix /desk and /inbox show 0 commits in both modes. A unit test covers the same-body case in api.test.ts.
- Home `/` shows one App, Shell, Home, HomeLaptop and ButlerRail commit in some 12 s windows. Not once per poll: two longer TRACE runs showed none. Likely a late startup commit. Next probe: repeated `TRACE=1` runs to time it.
- Home Hero re-renders about 7.6 times a second from its own animation state. That belongs to item_176.
- Not covered by AC3: /api/brief, /api/butler/main and /api/state/notes have no fixtures (404), so the Brief and butler polls and useConversation were not checked.
- Headless quirks: the head loop sometimes never starts in headless (0 draws, on main too). With `nest.theme=gundam` and `nest.mode=dark` set the strip got 0 draws in every run. Not chased.
- Tests: `npx vitest run` 93 files, 734 tests, all pass. `npx tsc -p .` clean. `npm run audit:scroll` not run (no layout change). Live dist not rebuilt, core not restarted.
- Left: AC2 (Desk CSS animations), the Home intermittent commit, the uncovered polls, AC4 feel for the owner, merge to main.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-15T22:10:04.312887+00:00 | cdx | f0af952312a04d2d967e15951cceec55 | item-249-idle-render | running |  |  |
| 2026-11-25T09:12:13.195208+00:00 | afk | afk-nest-lag | Measure, fix the Ops hatch repaint | succeeded |  | Probe and before/after in Notes; head idle loop paused on a look decision; AC3 not started |

# Audit 2026-12-08
- Progress set to 40%. Built: Doc Measurements 2026-11-25 (AC1), c4c4fb0 Ops hatch fix, 9c9bf87 hero pauses when unseen; idle Desk 0.2-2.2% main thread. Left: AC3 poll-unchanged render test not started; head idle motion D picked 66058d5 but not built
- 2026-12-16 roadmap driver: back to Ready, kept open as the umbrella for Nest smoothness; parked until R2a screens land.
