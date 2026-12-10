## item_420_living_head_across_nest - Living head across Nest
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 90%
> Confidence: 85%
> Progress: 0%
> Complexity: Medium
> Theme: General
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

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
- S3 Page build: on route change the head sweeps across the new page; each section lands under a short scan line as it passes (sections fade in in its wake), then it returns to rest. Skipped on back-to-back changes within 1 s.
- S4 System reactions (small gestures, no flight): run done green (nod), run failed (brace, already), MR merged / pipeline green (present), quota past 85% (glance at the meter), night hours (dims, eyes half closed), owner idle 2 min (follows the cursor with its eyes).
- S5 Clicks on the head open the chat on the thing it points at (the needs-you item or ask), not a blank chat.

# Acceptance criteria
- AC1: Chat open and close are one continuous motion, no frame without a head.
- AC2: With an open needs-you item the head points at it at rest; with none it shows the working or idle face.
- AC3: A page change plays the build sweep once; fast navigation never queues sweeps.
- AC4: Each S4 event plays its gesture in the live app (test with forced data like the step 8 check script).
- AC5: Reduced motion turns every one of these off.

# AC Traceability
- AC1..AC5 -> roam.test.ts unit tests + live checks with .tmp scripts in tools/nest.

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
- Rationale: Owner ask on the live head. Order S1, S2, S5, S3, S4.

# Notes
- Design notes: vault Research/nest-motion/design-notes.md (2026-12-10).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

