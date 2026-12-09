## item_404_workspace_motion_engine - Workspace motion engine with View Transitions
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 40%
> Complexity: Medium
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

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
- Left: default on after OK, W3 overlay, W7 backgrounds, calm setting.
