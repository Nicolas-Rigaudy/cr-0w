## item_500_r4_vn_rework_small_on_the_desk_chat_first_in_its_thread_its_own_droid_and_voice - R4-VN rework: small on the Desk, chat first in its thread, its own droid and voice
> From version: 1.0.0
> Schema version: 1.0
> Status: Draft
> Understanding: 80%
> Confidence: 75%
> Progress: 0%
> Complexity: High
> Theme: Nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: Rework where and how R4-VN shows in Nest (Desk strip and chat pane), then give it its own droid and voice.
- Keywords: nest, supervisor, R4-VN, desk strip, chat pane, droid, persona
- Use when: designing or building any R4-VN surface in Nest.
- Skip when: supervisor event handling (items 412 to 415, 435).

# Problem
- Owner, 2026-12-22: "it's really bad needs a rework on where and how r4vn is displayed so i can work better. the bar takes too much space on desk. and in the chat it's header takes the whole space so the chat is hidden. r4VN also doesn't have its own personality and bot so this could be a thing to implement".
- Owner screenshots: vault `CR-0W/Research/r4vn-rework/owner-shots/`.
- Seen in them and in the code:
  - Desk: `SupervisorStrip` is a full-width card. Its children are already Desk rows, and sessions show raw ids (`h-20261222-095629-baa8`).
  - Chat pane: the CR-0W droid stays on top of the R4-VN thread (`ButlerRail`), then `SupervisorDetail` adds a second droid, the children and the fix log (up to 42% height). The thread keeps a sliver.
  - The top droid shows CR-0W's mood and line while the R4-VN thread is open.
  - Both use the same droid model (`RailHead`). `internal/supervisor/persona.md` holds rules, with no character.

# Scope
- In:
  - Boards first, owner picks (Nest design system, gundam dark or the theme in use), laptop and phone:
    - Desk: where R4-VN lives and how small. It takes more room only when it needs the owner.
    - Chat pane: conversation first. One droid at most, state on one line, children and fix log on demand.
    - R4-VN's own droid: a distinct silhouette, face and colour in the same rendering style as CR-0W.
  - Voice: two or three short persona samples for R4-VN, distinct from the butler, on real events. Owner picks.
  - Children named by task, never by raw id.
  - Build after the picks: Desk, chat pane, droid, `internal/supervisor/persona.md`.
- Out:
  - What R4-VN is allowed to do. Its limits and rules stay as they are.
  - Mission row and Steer box (item_497).

# Acceptance criteria
- AC1: The owner picked a board for the Desk, the chat pane and the droid, and a voice sample, before any build.
- AC2: With three live children and no question, R4-VN takes no full-width card on the Desk.
- AC3: On the R4-VN thread, the messages hold most of the pane height on laptop and phone, with several children and a filled fix log.
- AC4: The droid, mood and line shown on a thread belong to the agent of that thread.
- AC5: No raw child id shows in any R4-VN surface.
- AC6: R4-VN replies in the picked voice, and its rules in persona.md are unchanged.
- AC7: Merged, pushed, built and checked on live Nest, laptop and phone.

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
- Request: (to be linked)
- Primary task(s): (none yet)

# Priority
- Priority: Medium
- Rationale: Default until groomed.

# Notes
- Read `local/owner-prefs.md`, `local/prefs/design.md` and `local/runbooks/design-toolkit.md` first.
- Replaces the look delivered by `item_416_supervisor_card_on_the_nest_desk` (pick A, 2026-12-15).
- item_497 also changes the Desk: build one after the other.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

