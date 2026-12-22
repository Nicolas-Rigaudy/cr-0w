## item_502_nest_motion_review_and_rework_a_calm_desk_first_then_every_screen - Nest motion review and rework: a calm Desk first, then every screen
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Gate: owner
> Understanding: 85%
> Confidence: 75%
> Progress: 0%
> Complexity: High
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Review every animation in Nest with the owner, tone the Desk down, fix or drop the ones that look random, then finish the other screens.
- Keywords: nest, motion, animation, desk, target lock, calm, drones, wires, view transitions
- Use when: changing, adding or removing any motion in Nest.
- Skip when: static layout work.

# Problem
- Owner, 2026-12-22: "i want to tone down the animations a bit on desk cause it's always moving a bit too much and some seem a bit buggy or random like the target etc. so we need to plan a session to review and rework and update and upgrade all of nest's animations since that work was never really finished".
- Read in the code (2026-12-22), not yet measured live:
  - The target is the target lock (Lab W3), `planLock` and `lockRun` in `tools/nest/src/motion/system.ts`. It plays once per page after each full load. It crosses up to three pieces picked by position on the page, then locks on the first visible row that needs the owner.
  - It measures its boxes before the page entry and never follows them. A row that moves or a list that refreshes would leave it on the wrong place. To confirm with a recording.
  - Endless loops on the Desk come from several places: the ring spin (`theme.css` `desk-spin`), the `.live` stripes, the `Pulse` on each working row, `Wires`, the living background (`motion/living.ts`) and the roaming droid. No shared limit says how many may move at once.
  - Calm (Settings, Motion) is all or nothing. It turns off page motion, pulses, wires and the roaming droid. The ring spin and `.live` stripes are not tied to it.
- Seven motion items were left open: 249, 401, 402, 403, 404, 405, 406.

# Scope
- In, in this order:
  1. Inventory: every animation per screen, with its trigger, what it tells the owner, its length, whether it loops, and a verdict: keep, calm, fix or drop. Record the Desk idle for 30 s with live data and count what moves.
  2. Motion rules, one short page the owner approves: at rest the Desk is still, motion marks a change and then stops, a limit on what moves at once, what earns a loop.
  3. Desk: clips before and after for each verdict, owner picks, then build. The target lock is its own ask: fix it, limit it to a new need, or drop it.
  4. Other screens with the same rules: Home, Inbox, MRs, Ops, Agenda, Reports, Chat, rail. Phone included.
  5. The open items: each is folded in, finished or dropped with the owner's word, then closed or rewritten.
- Out:
  - Static layout of any screen.
  - R4-VN's place, droid and voice (item_500). Mission row and Steer box (item_497).

# Acceptance criteria
- AC1: The inventory covers every animation in `tools/nest/src`, and the owner gave a verdict on each group.
- AC2: The owner approved the motion rules before any build.
- AC3: With nothing changing, the Desk holds still for 30 s, apart from loops the owner chose to keep. Shown by a recording.
- AC4: The target lock is dropped, or stays on its row through a refresh, a scroll and a resize. Shown by a recording.
- AC5: Calm and the system's reduced motion stop every loop, the ring and stripes included. Covered by a test.
- AC6: An idle Desk spends under 5% main-thread time (item_249 AC2).
- AC7: Items 249 and 401 to 406 each have a final state.
- AC8: Merged, pushed, built and checked on live Nest, laptop and phone.

# AC Traceability
- AC1, AC2 -> scope 1 and 2. Proof: inventory and rules in the vault, owner answers.
- AC3 to AC6 -> scope 3 and 4. Proof: recordings, test, trace numbers.
- AC7 -> scope 5. Proof: status of the seven items.
- AC8 -> all. Proof: commits on main and live check.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: (none yet)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: The owner sees it all day on the Desk.

# Notes
- Kind: owner session, since each step needs picks. First session covers scope 1 to 3 up to the picks. The build runs in a fresh session.
- Order (owner, 2026-12-22): the whole item, review included, starts after the new designs are live (item_500 and item_497).
- Read first: `local/owner-prefs.md`, `local/prefs/design.md`, `runbooks/motion-iteration.md`, vault `CR-0W/Research/nest-motion/`.
- Reuse `scripts/page-reel.mjs`, `lab-reel.mjs`, `motion-check.mjs`, `motion-compare.py`. One clip per ask.
- Earlier owner pick to respect: hero still at idle, with short bursts (item_249, motion D).

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |
