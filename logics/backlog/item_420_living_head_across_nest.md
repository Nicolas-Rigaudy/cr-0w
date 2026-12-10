## item_420_living_head_across_nest - Living head across Nest
> From version: 1.0.0
> Schema version: 1.0
> Status: Done
> Understanding: 100%
> Confidence: 95%
> Progress: 100%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-10 16:01:56

# AI Context
- Summary: The roaming GL head (item_405 step 8) becomes the system's presence in Nest: it builds pages, points at what needs the owner first, morphs into the rail chat head, and reacts to system events.
- Keywords: nest, hero, roam, RoamHead, rail, needs you, page transition, shared element
- Use when: changing what the roaming head does or reacts to.
- Skip when: changing the head model or its GL look.

# Problem
- Owner (2026-12-10): "maybe it should have an animation when page changes as if he's the one building the new page; right now only thing he does is building stuff, but stuff in needs you he should point me at in priority; when chat opens or closes it disappears then reappears in chat where it should go there and expand. what's the plan to make the hero more lively and more integrated with the whole system".
- Today: it rests (working face while sessions run), flies on new failure / MR / Inbox ask, and shrinks into the rail strip before the chat opens.

# Scope (one step = one commit, live on main, owner checks live)
- S1 Chat morph: opening the rail, the head flies to the rail's head slot and grows to its size, then hands over to the rail head; closing, the rail head shrinks and flies out to the rest spot. One shared rect (rail head slot) read before the swap; no fade gap.
- S2 Needs you first: an attention order: failed turn or blocked ask > open MR review > Inbox ask > anything else. At rest the head points at the top Needs-you row (Desk) or the Inbox tab (other screens) with a slow repeat (every 2 min while unanswered, stops once seen: hover or click on the target). Working face only when nothing waits on the owner.
- S3 Page build, deeper (owner 2026-12-10: "could be looked into deeper to have more animations on app events like this and more than just him sweeping across the screen"): first a concept list, sent as an Inbox ask before building: every app event (route change, section load, refresh, launch, dispatch, run start/end, MR open/merge, ask answered, mail in, rail resize, theme switch, error/offline) mapped to what the head does (tool gestures: places panels, welds a row, plugs a wire, stamps a badge, scans) and what the page does with it (sections assembled, rows dropped in, panels slid). Owner picks per event; then build the picked ones. Fast navigation never queues animations.
- S4 System reactions (small gestures, no flight): run done green (nod), run failed (brace, already), MR merged / pipeline green (present), quota past 85% (glance at the meter), night hours (dims, eyes half closed), owner idle 2 min (follows the cursor with its eyes).
- Click stays as today: it opens the butler chat (owner 2026-12-10).

# Acceptance criteria
- AC1: Chat open and close are one continuous motion, no frame without a head.
- AC2: With an open needs-you item the head points at it at rest; with none it shows the working or idle face.
- AC3: Concept ask sent; the picked event animations play live; fast navigation never queues them.
- AC4: Each S4 event plays its gesture in the live app (test with forced data like the step 8 check script).
- AC5: Reduced motion turns every one of these off.

# AC Traceability
- AC1 -> S1 f2d5962: head on screen at every 60 ms sample through open and fold (local/state/shots/item420/s1-*).
- AC2 -> S2 a2501b2: attention order in roam.ts with unit tests; the head flies to the top needs-you row once, then turns its gaze toward it.
- AC3 -> S3 d3f5dc3: concept ask 20261210-143107-30c32d (all 12 picked); events.ts diff + events.test.ts; the latest event wins, no queue. Dispatch, route and theme checked on a dev server (local/state/shots/item420/s3-check.mjs).
- AC4 -> S4 85873e9: forced MR and quota data on a dev server fired present and the meter glance; night and idle checked by crop.
- AC5 -> every gesture and page effect checks motionOn() and returns when reduced motion is set.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: item_405 follow-up (roaming head, step 8)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Owner ask on the live head. Order S1, S2, S4, then the S3 concept ask and build.

# Notes
- Design notes: vault Research/nest-motion/design-notes.md (2026-12-10).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-10T15:24:01+01:00 | cr-0w session | f2d5962 | S1 chat morph | succeeded | main | live |
| 2026-12-10T15:30:25+01:00 | cr-0w session | a2501b2 | S2 needs you first | succeeded | main | live |
| 2026-12-10T15:49:04+01:00 | cr-0w session | 85873e9 | S4 small reactions | succeeded | main | live |
| 2026-12-10T16:00:34+01:00 | cr-0w session | d3f5dc3 | S3 app events | succeeded | main | live as index-9vUfG1ev.js; the owner checks launch, run end, answered, mail, offline, rail, load and refresh live |
