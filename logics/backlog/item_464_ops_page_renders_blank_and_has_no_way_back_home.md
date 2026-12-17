## item_464_ops_page_renders_blank_and_has_no_way_back_home - Ops page renders blank and has no way back home
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 80%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Nest Ops renders blank and the owner has to retype the URL to get back home.
- Keywords: ops, page, renders, blank, way, back, home
- Use when: Ops shows nothing or the nav is gone on Ops.
- Skip when: the layout pass (item_465).

# Problem
- The owner opens Ops and gets a blank page. No nav is left, so getting back home means retyping the URL.

# Scope
- In:
  - Live load of /ops on the tailnet build in every theme: console errors, failing API calls.
  - Fix the cause. A render error on one screen keeps the app nav and shows the error (error boundary per screen).
  - A test that fails on a blank Ops.
- Out:
  - Layout changes (item_465).

# Acceptance criteria
- AC1: Ops renders with live data in cyber, modern and gundam on laptop and phone.
- AC2: A screen that throws keeps the nav and shows a readable error.
- AC3: vitest test that fails on a blank Ops; shots every theme.

# AC Traceability
- AC1 -> this slice.
- AC2 -> this slice.
- AC3 -> this slice.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: High
- Rationale: Owner blocker on the daily work surface (road_003 R2a, top).

# Notes
- Asked by the owner on 2026-12-17 through the hub.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |


## Closing note 2026-12-17
- Live load: headless Ops loads in cyber, modern and gundam at 1440 and 390, plus a click walk, showed no page error, no console error and no failed API call. The blank did not reproduce.
- Cause of "no way back": Nest had no error boundary, so any render throw unmounted the whole app, nav included.
- Fix: `ScreenBoundary` wraps every screen inside Shell, keyed by path. A throw keeps the nav and shows the error, Try again (refetches the feed) and Back to Home.
- Ops keeps its last payload per day or week and paints it at once on a return, before the reload.
- Tests: `Ops.render.test.tsx` draws Ops with loaded lanes in every theme at laptop and phone and fails on a blank page; `ScreenBoundary.test.tsx` covers the error card. Live shots after the build: all six render.

## Reopened 2026-12-17
- The owner still saw Ops fail: "Ops hit an error: date value is not finite in DateTimeFormat.format()".
- Cause: `Intl.DateTimeFormat.format` throws a RangeError on an invalid Date. Ops formatted every span and queue time raw (`clock`, `parisDay`, day and lane labels), so one unparseable time in the feed or in the cached payload threw the whole screen into the boundary.
- The live payloads for today and W51 carry no unparseable time, so the bad value came from a transient feed or the cache. Core sends no bad field today.
- Fix: every Nest date format goes through `fmt` (`src/format.ts`), which shows a dash for a missing or invalid time. Ops runs `cleanOps` on each load: it drops spans and days that do not parse and blanks a bad queued start.
- Tests: `src/format.test.ts` feeds `bad`, empty, null and an invalid Date; `Ops.render.test.tsx` renders Ops with a bad span and queue time.

