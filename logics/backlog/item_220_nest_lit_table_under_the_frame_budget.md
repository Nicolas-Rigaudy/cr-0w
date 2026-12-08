## item_220_nest_lit_table_under_the_frame_budget - Nest lit table under the frame budget
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 70%
> Progress: 80%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-11-19 17:46:49

# AI Context
- Summary: Bring the lit holotable (`?table=a|b`) under the item_159 frame budget: 10 ms laptop, 16 ms fold, median, live path. Today 16.1 ms laptop, 15.2 ms fold.
- Keywords: nest, hero, holotable, frame time, perf, cache, table flag
- Note: the lit table is now the default (no flag); the budget applies to the live hero.
- Use when: speeding up the lit table in `tools/nest/src/hero/scene.ts` and `planets.ts`.
- Skip when: changing the look (owner picks in item_217 are locked: C2 board, moons B, labels B).

# Problem
- The lit table adds about 9 ms per frame over the default table (item_216 Outcome, 2026-11-17 idle run): planets ~3.5 ms, hex foot fill ~1.5 ms, rest of the board (hex grid, radar, stalks, moons) ~4 ms. Laptop misses its 10 ms budget; fold is 0.8 ms under 16 ms; maxes miss everywhere.

# Scope
- In:
  - Profile one live frame first (Chrome performance trace via `scripts/hero-table.mjs` or a `?bench=N` run) and record the top costs before changing code.
  - Cache what does not change between frames: the hex grid and foot fills only move with `spin`; draw them once per spin step (or into an offscreen grid) and reuse.
  - Cut splat counts where the look holds: hex fill step (`0.02 / e`), moon orbit dots and trail strands (`moonTrails`), stalk steps.
  - Planets: reuse the per-cell ray cast for cells outside every planet's screen box (skip them early), check the noise cache hit rate.
- Out:
  - Look changes. Any visible change goes to the owner as before/after shots first (crow-compare).
  - The default table (no flag): stays pixel-identical.

# Acceptance criteria
- AC1: `scripts/hero-table.mjs perf a` on an idle machine, at rest and while spinning, recorded in this item with before/after. The owner picks the trim level from the compare page (budget item_159: 10 ms at 1440x900, 16 ms at 707x691).
- AC2: The lit table stays pixel-identical for every non-look cut (`scripts/hero-table.mjs hash a` and `rehash a` vs baseline); the no-flag `hash` stays identical too while its code exists.
- AC3: Real-app shots of `?table=a` (laptop, phone, with injected sessions) match the current look; any difference shown to the owner before commit.
- AC4: tsc clean, vitest green.
- AC5 (from item_218): when a device misses the budget, the hero falls back to the plain table; proven by a forced slow run.

# Dependencies
- item_216, item_217 (built). Budget: item_159.

# Links
- Request: req_062. Budget: item_159. Numbers: item_216 Outcome (2026-11-17).

# Priority
- Priority: Medium
- Rationale: The lit table is behind a flag; the budget gates making it the default.

# Notes
- Measure on an idle machine: check `ps -eo pcpu,args --sort=-pcpu | head` first. Stuck image viewers once doubled the numbers.
- Headless scripts need `PLAYWRIGHT_BROWSERS_PATH` set to the local Playwright browser cache.
- 2026-11-19: frame times with the lit table as default, before the table fit: laptop 7.4/18.0 ms, inner 20.1/32.5 ms, phone 8.4/12.4 ms (drawScene median/max). Inner was the worst; the item_259 fit (c292f40) shrinks its planets, so measure again on an idle machine first. Top self time on inner: fillText 15.7%, fillRect 5.7%, draw 4.2%, castPlanets 3.2%.
- 2026-11-19: `hero-table.mjs bench a` measures under load (frame/calib ratio + exact canvas call counts). Baseline, 3 runs on a loaded machine (load avg 8), frame now includes the raster flush: laptop ratio 5.7-7.0 (p10 4.3-5.0), inner 6.3-6.7 (p10 4.2-4.9), cover 4.2-4.4 (p10 3.2-3.3). Per frame: laptop 3674 fillText / 879 fillRect / 6024 chars, inner 4826 / 1828 / 7308, cover 3237 / 1057 / 5105. Use these to judge each change; AC1 absolute ms still needs one idle run.
- 2026-11-19 change: in the lit table, each pass draws its planet cell backgrounds as one cols x rows image, scaled up without smoothing, instead of one fillRect per cell. Their glyphs then join the text runs. Per frame: fillRect 879/1828/1057 → 0, fillText 3674/4826/3237 → 3518/4367/3032. Bench p10 ratio (load avg 10): laptop 4.2-4.9, inner 3.7-3.8, cover 2.6-2.8. Pixel diff: 0.16-0.40% of pixels, on planet rims only; identical at 3x zoom. Default hash unchanged.
- Tried, reverted: 16-step alpha for text runs. It cut fillText by another 15% but changed 2.5-3.5% of pixels (a look change).
- Remaining lever: about 3000-4400 fillText calls per frame, mostly single glyphs (distinct alpha per cell). Only a WebGL cell-grid renderer (glyph atlas, the gl/head.ts pipeline) removes them. Owner chose WebGL: item_270.
- 2026-11-20, AC1 met with item_270 (WebGL table, default when `liveHeadOk()`): idle `perf a` (load 2), median/max ms GL vs 2D: 1440x900 5.0/26 (3 of 4 runs, one 9.1) vs 11.0/24, 707x691 6.5-7.7 vs 13.7-14.0, 368x812 4.8 vs 10.1. Under budget on GL; 2D stays over on laptop. 
- 2026-11-20, AC5: `src/hero/budget.ts` times each table frame (drawScene); after 5 warm-up frames, if the median of the next 30 is over 16 ms (one 60 fps frame, owner pick 2026-11-20), the hero switches to the plain table for the page load. `localStorage nest.table = lit | plain` forces a table. `scripts/hero-budget.mjs` (CDP CPU throttle 20x): normal lit, slow plain, both overrides win; ok. tsc clean, vitest 33 files / 245 green, build ok.
- Next in order: item_220, then item_259 (mockups first), then item_221 (owner 2026-11-19).

# Outcome (2026-11-17)
- Profile (`hero-table.mjs prof a`, new mode): fillText and the canvas flush (drawImage) were ~40% of the lit frame. With no glyph drawing at all the frame was 6.4 ms.
- Changes, lit table only, pixel-identical (lit hash and pixel diff unchanged, default hash unchanged):
  - `paint`: neighbour ASCII glyphs of one style go out as one fillText, letter-spaced to the cell width (avg run 1.8 cells).
  - `hexOnPlane`: corners projected once, samples lerp x*z, y*z, z (feet fill was the top JS cost).
- Tried, no gain, reverted: glyph atlas (drawImage per cell, slower), per-row batched sphere backdrops.
- `perf a`, median/max ms, back to back on the same machine:

| Size | Before | After | Budget | Default |
|---|---|---|---|---|
| 1440x900 | 16.3/42 | 12.4/21 | 10 | 7.5 |
| 707x691 | 14.6/30 | 11.3/23 | 16 | 6.9 |
| 368x812 | 14.6/32 | 11.3/24 | 16 | 7.0 |

- AC1: fold passes, laptop misses by 2.4 ms (reported to the owner, item_159 AC4). Bench spins every frame (drag worst case); at rest spin is fixed.
- Left to reach 10 ms: cache the board and feet per spin value (helps rest, not drag), or look trims (owner pick).
- AC3: drawScene frames are bit-identical to before, so the real app look is unchanged. AC4: tsc clean, vitest 200 green.

# Outcome (2026-11-17, run 2: owner decisions of the day)
- Bench: `perf` now reports median/p95 for drag (spin turns every frame) and rest (spin fixed, clock runs) at 1920x1080, 1440x900, 707x691, 368x812. `rehash` draws each frame twice and hashes the second (cache replay path).
- Baseline hashes (`hash a`, 1440/707/368): `ba3b342ef7cf 6a28a978a7da 6a1df29f82ce`, `4dabf12d3e9b 5d74441b9e42 2a710c4ebb08`, `2459d7dcbf30 c33813a595e7 1098952f02e4`. No flag: `62584df065d8 d1acf6c2c928 3ee0ae2c8e6d`, `f801e4593a30 8334c9dacd95 7a16b095c53d`, `d08021e405bc c64b826e170e dfd67a7071a3`. All unchanged after every commit below, `hash` and `rehash`.
- Profile at 1440x900 (`prof a`): fillText 22%, drawImage (bloom and flush) 20%, glyph batching (draw, emit, cells, rgba) 18%, put 3%, brokenRing 3%, shadePlanet 2.5%, makeGrid 1.2%.
- Scale vs hotspot: cells scale with the hero, so the grid is about the same everywhere (1440x900 hero 652x816 = 248x177 cells; fold 248x166; phone 248x172; 1920x1080 hero 1132x996 = 327x165). Pixels at dpr 2 do not: 2.1M at 1440x900, 4.5M at 1920x1080, 0.5M on fold and phone. The JS work is the same per frame; the laptop extra is glyph raster and bloom over 4x the pixels. Scale effect, no laptop-only hotspot.
- Pixel-identical cuts, committed:
  - Static layers (hex grid, spokes, radar rings, rim and ticks, lens core, planet feet and stalks, rim footprints) record their cells once and replay while size, spin and colours hold. Helps rest only.
  - Planet ray cast skips cells whose ray passes outside the body bound (planet, ring, moons, gaps).
  - Broken ring geometry built once per tilt; the cell grid is reused while its size holds.
- Perf: the machine was loaded all run (loadavg 3.9 to 5.7, `ps` not allowed in the run). Identical code gave 17.7 and 29.7 ms on two runs, so no before/after ms are claimed. Rerun `perf a` on an idle machine, before (800f00a files) and after.
- Left: idle perf table; look trims (splat counts, trail strands, stalk steps) at 2-3 levels with ms at 1440x900 drag and before/after shots on one crow-compare page in the vault CR-0W folder, for the owner's pick.

# Outcome (2026-11-17, run 3: idle timings)
- Method: `perf a` with the HEAD bench script. Before = `scene.ts` and `planets.ts` from 800f00a (the only source files the three cuts touch), after = item-220 HEAD (52b7bf0 code). Runs alternated after, before, before, before, after, after, 90-120 s apart so the bench's own load settles.
- Machine: on battery all run (AC offline, `powersave` governor, cores at 0.5-1.4 GHz). The no-flag default table measured 12.6 ms drag at 1440x900 against 7.5 ms in run 1: every number below is about 1.7x a plugged-in run.
- 1-min load at the start of each run: after 1.04, 0.47, 0.40; before about 1.35, 2.50, 0.47. The 2.50 run followed a bench run with no pause; its medians match the other two within 0.6 ms.
- Median of the three run medians, ms; p95 is the range over the three runs:

| Size | Before drag | After drag | Before rest | After rest | Drag p95 before / after | Rest p95 before / after | Budget |
|---|---|---|---|---|---|---|---|
| 1920x1080 | 31.4 | 31.3 | 28.3 | 27.9 | 47-65 / 45-68 | 32-55 / 37-47 | - |
| 1440x900 | 21.4 | 21.5 | 19.8 | 19.8 | 43-49 / 37-45 | 23-31 / 25-41 | 10 |
| 707x691 | 19.1 | 18.5 | 18.0 | 17.3 | 40-44 / 31-36 | 21-28 / 22-31 | 16 |
| 368x812 | 19.1 | 19.0 | 17.6 | 17.5 | 36-39 / 32-36 | 22-27 / 21-23 | 16 |

- Default table (no flag), one run, same state: 16.6, 12.6, 11.3, 11.6 ms drag; 14.3, 11.6, 10.6, 10.7 ms rest.
- The three cuts give no gain beyond noise: under 0.7 ms at every size, rest included, where the static layer replay should help most.
- AC1: not met. On battery: 1440x900 is about 20 ms (budget 10), 707x691 about 17-18 ms (budget 16). Scaled by the default-table ratio (7.5 / 12.6), a plugged-in run would land near 11.8-12.8 ms at 1440x900 (miss) and 10.3-11 ms at 707x691 (pass). The scaled figures are estimates.
- Next probe: check that the static layer cache hits on the `perf` rest path (`t`, `sweep` and `pulse` change every frame there). Re-time plugged in.

# Outcome (2026-12-08: rebased on main, ready to land)
- Branch `item-220`, rebased on main, fast-forwards cleanly. Not merged yet: the run's allowlist refused `git fetch . item-220:main`. Left: fast-forward main, push, then close this item.
- Rebased onto main (WebGL table item_270 default, 2D lit table as fallback, `budget.ts` plain-table switch). All three cuts still apply to the 2D lit path; none dropped. The camera depends on size only, so the static-layer keys still cover every input. The bench script keeps main's `bench`, `fallback` and `TABLEGL` modes and gains `rehash` and drag/rest `perf`.
- AC2: hashes identical to main at 1440x900, 707x691, 368x812: default `hash` (`7a9599e31364`, `b7c6215576a6`, `d08021e405bc` first frames), lit `hash a` on the WebGL path (`2138c5b87553`, `301abf0d8d13`, `8293ecd1bc02`), lit `hash a` and `rehash a` on the 2D path with `TABLEGL=off` (`057d41b84c4c`, `4af19b186d2e`, `8352d7096fb1`).
- AC4: tsc clean, vitest 82 files / 656 tests green.
- Perf, 2D path (`TABLEGL=off perf a` and `bench a`), before = main `scene.ts` and `planets.ts`, after = this branch, same bench script, two alternating rounds. The machine was busy with other sessions: load average 7 to 9 all run, so the ms are noisy.

| Size | Drag before | Drag after | Rest before | Rest after | Bench ratio before | Bench ratio after |
|---|---|---|---|---|---|---|
| 1920x1080 | 31.3, 20.5 | 26.7, 26.8 | 20.4, 21.2 | 22.1, 28.3 | - | - |
| 1440x900 | 23.1, 19.6 | 26.8, 19.7 | 22.1, 35.3 | 30.0, 20.9 | 7.45, 7.07 (p10 5.58, 5.61) | 6.88, 6.81 (p10 4.73, 4.56) |
| 707x691 | 12.1, 15.4 | 27.0, 15.8 | 12.3, 16.2 | 24.9, 12.2 | 4.61, 3.85 | 4.48, 4.38 |
| 368x812 | 12.0, 13.4 | 39.2, 11.8 | 11.4, 11.7 | 19.5, 9.4 | 3.53, 3.41 | 3.26, 3.41 |

- Drag/rest are drawScene median ms per run. Canvas calls per frame are the same before and after (fillText 4251 / 3154 / 3032): the cuts are JS-side only. The load-proof bench ratio drops at 1440x900 (median about 6%, p10 about 17%); the other sizes are within noise, in line with the 2026-11-17 idle run.
- AC1 is met by the WebGL table (2026-11-20 note). The 2D path stays the fallback, over budget on the laptop size, behind the AC5 plain-table switch.
- AC3: 2D and WebGL lit frames are bit-identical to main, so the real-app look is unchanged.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-08T15:27:24.443138+00:00 | cdx | e54e512c9b0f4be2acb92683a5af07c3 | Hologram table speed: land the branch on main | running |  |  |
| 2026-11-17T16:47:57.940247+00:00 | cdx | 42084dcb91f84f518f85c3ca10d10e9c | item_220 idle timings | succeeded |  |  |
| 2026-11-17T15:47:26.896209+00:00 | cdx | 692a9fb6005f4d0a96f31fce0fa5a955 | item_220 lit table trims | succeeded |  |  |
| 2026-11-17T15:29:43.258801+00:00 | cdx | 96da966c78a04cc895ad543f02105856 | item_220 lit table frame budget | succeeded |  |  |

# Audit 2026-12-08 (reopened)
- Marked Done but its five commits (10c2251, 96c143f, 52b7bf0, 60c28f1, 557f85e) live only on branch `item-220`, never merged. Main's hero scene has moved on since, so the cuts must be ported onto main and re-measured.
