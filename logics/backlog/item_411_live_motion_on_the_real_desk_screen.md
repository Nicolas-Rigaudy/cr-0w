## item_411_live_motion_on_the_real_desk_screen - Live motion on the real Desk screen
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
- Summary: Apply the live motion level to the real Desk screen, keeping its layout and components; replaces the Lab page mock.
- Keywords: live, motion, real, desk, screen
- Use when: Building Desk motion under req_036.
- Skip when: Colour pass (req_085).

# Problem
- Owner picked **live** (ask 20261209-003826-325b02) but said the Lab page prototype is not Desk: new boxes put together. The motion must sit on Desk as it is.

# Scope
- In:
  - Read `tools/nest/src/screens/Desk*.tsx` first and list its real blocks (cards, lists, rail, header).
  - Map each Lab effect the owner kept to one real Desk block and real data; an annotated 2D sketch of that map for the owner before building.
  - Build behind a toggle (motion level live) per theme; entry per theme (gundam plot, cyber raster, modern rise).
- Out:
  - New layouts or new mock cards; colour changes (req_085).

# Acceptance criteria
- AC1: Desk keeps its current layout and components; only motion is added.
- AC2: Every motion maps to a real Desk signal.
- AC3: Owner OK on the sketch before build, then on the live page.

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
- Request: req_036
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Generated locally by logics-manager.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

