## item_404_workspace_motion_engine - Workspace motion engine with View Transitions
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Gate: owner
> Understanding: 90%
> Confidence: 85%
> Progress: 80%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.
> Indicators reviewed: 2026-12-22 10:10:49

# AI Context
- Summary: Real-app engine for the workspace motion: View Transitions on route change, an overlay for reticle and living background, calm mode.
- Keywords: workspace, motion, engine, view, transitions
- Use when: Wiring page transitions in Nest.
- Skip when: Lab-only experiments.

# Problem
- The W group in the Lab runs on mock boxes. Real Nest screens need the same feel: one desk that rearranges, cards that morph between pages.

# Scope
- In:
  - document.startViewTransition on route change, view-transition-name per card id, theme keyframes on ::view-transition-old/new.
  - Overlay layer between background and cards for the reticle (W3) and living background (W7), fed by sessions and asks.
  - Calm mode and prefers-reduced-motion give instant swaps.
- Out:
  - Per-screen layouts (items 405, 406).

# Acceptance criteria
- AC1: Changing page in Nest morphs shared cards in all three themes, verified live on the tailnet.
- AC2: Calm mode turns every transition off.
- AC3: Tests and build pass.

# AC Traceability
- request-AC1 -> This backlog slice. Proof: bounded delivery slice.
- request-AC2 -> This backlog slice. Proof: promotable backlog item.
- request-AC3 -> This backlog slice. Proof: delivery chain includes a task-ready backlog item.

# Decision framing
- Product framing: Not needed
- Architecture framing: Not needed
- 2026-12-09: shared page entry and page change approved on gundam (v6, b93b15c), cyber and modern (v7, cyan W1 scan, no double brighten). Asks 20261209-113422-14df35, 20261209-114110-46768d, 20261209-114110-cff23e: Keep. Loop and lessons in runbooks/motion-iteration.md. Shared primitives (list rows, card open, status change) handed to a new session at 12:44, until 14:00.

# Links
- Product brief(s): (none yet)
- Architecture decision(s): (none yet)
- Request: req_036_fun_layer_for_crow
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Dependencies: After the owner picks W1-W7 (Inbox ask 20261208-231455-84172e).
- Execution order: 402, 401, 403 (parallel), 404, 405, 406.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

# Notes 2026-12-09
- Owner direction: motion is a design system shared by every page. First slice built: `src/motion/system.ts` and `system.css` give every page the same entry and page change (view transition, chrome holds), per theme, behind `?motion=preview`. Reel: `scripts/page-reel.mjs`. Ask 20261209-100109-a80c89.
- v1 rejected (light clips, no real draw-in). v2 (1c5aacd): W1 layers per box, late content drawn as it arrives, reel forced to dark mode. Ask 20261209-104241-ab804d.
- Shared primitives (preview only): list rows (c7248e2, W5 reorder + W1 new row, asks 20261209-115110-*) and card open (44472aa, W4 container transform for sheets and dialogs, asks 20261209-115948-*). Reels: `page-reel.mjs --clips=rows|card`. Status change (dbfaeab, G1/G2 mark on any tag that changes, asks 20261209-120206-*). Verdicts 2026-12-09: card open and status change Keep on all three themes; list rows Keep on cyber and modern. Gundam rows v1 "lacking compared to the render"; v2 (1d26f76) frames moving rows and makes the mover a solid part, ask 20261209-122147-e53b3b: Keep. All three shared primitives approved on every theme, still behind `?motion=preview`.
- Target lock (W3, 3dba808, preview only): reticle hunts and locks on the first need of a page once per load. Asks 20261209-133757-*: Keep on all three (2026-12-09).
- Living background (W7, 906eb1c, preview only): canvas under the content, effects around the work and need panels, gutters only. Asks 20261209-135813-*: modern Keep, gundam and cyber Not yet. v2 (d8b6d3b): gundam drafting machine, cyber dots only, asks 20261209-141514-414b5c (gundam) and -94a640 (cyber): Keep. Approved on all three themes.
- Calm mode (5bcaaf1): Settings, Look, Motion On / Calm per browser; reduced motion still wins (AC2).
- Default on (owner OK 2026-12-09, c2c3168): motion on for everyone, Calm in Settings, reduced motion wins.
- 2026-12-16 roadmap driver: back to Ready, motion work parked (road_003 R1); waits for the owner's motion picks.
