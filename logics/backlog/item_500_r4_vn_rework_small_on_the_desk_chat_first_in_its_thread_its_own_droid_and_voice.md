## item_500_r4_vn_rework_small_on_the_desk_chat_first_in_its_thread_its_own_droid_and_voice - R4-VN rework: small on the Desk, chat first in its thread, its own droid and voice
> From version: 1.0.0
> Schema version: 1.0
> Status: Ready
> Understanding: 95%
> Confidence: 90%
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

# Owner picks
Build from these, in vault `CR-0W/Research/r4vn-rework/` (history in `design-notes.md`):
- Chat pane: `chat/chat-final.png`
- Desk: `desk/desk-final.png`, sidebar and trips in `desk/desk-sidebar.webp`
- Droid: `droid/droid-r3-2.webp`
- Voice: `voice/voice-r2-3.png`

Picks in order, later lines win:
- Desk (2026-12-22): `desk/desk-3.png`. No bar. Head and "watching N" on the folded chat edge, at the right of the Desk title on phone. A question becomes a normal Needs you row with R4-VN's head.
- Chat pane, direction (2026-12-22): the droids are the tabs. CR-0W and R4-VN share one panel layout: tabs, scene, a small section of what matters now, then the chat. Each keeps its own droid, personality and function.
- Chat pane, scene (2026-12-22): full scene on arrival (`chat/chat-r2-1.png`). It folds into the small side scene (`chat/chat-r2-2.png`) when the owner scrolls or types. The folded state is the one that meets AC3. Final board with the picked droid open.
- Voice, direction (2026-12-22): short, robot or radio style, nearly mechanical, in contrast with CR-0W's butler tone.
- Voice, picked sample (2026-12-22): signal word first, `voice/voice-r2-3.png`. One signal word, then the facts. The rules in `persona.md` stay as they are.
  - All well: "Clear. Three running."
  - Waiting on the owner: "Waiting. Design session needs you."
  - Failure: "Fault. Price fix stopped on budget. One call, zero commits. No restart: same fix under edit."
  - Asking to start: "Request. Units run, $4. Start?"
- Droid, direction (2026-12-22): raven, with a better head, beak, eyes and crest, and no neck base. Round 2 pick: the raven head (`droid/droid-r2-2.png`), with more moving parts than the eyes: beak, crest, wings, an in-between of head and full body.
- Droid, final pick (2026-12-22): raven head with two floating wings, `droid/droid-r3-2.webp` (moving) and `droid/droid-r3-2.png` (still). The wings act like CR-0W's arms. The beak opens when it speaks, the crest rises when it needs the owner and lies flat while watching, the head turns while watching and bows on a failure.
- Final boards (2026-12-22, ask 20261222-122528-08e2b9): approved, with three changes. They override the lines above.
  - The tabs carry no droid. Each tab gets some styling, more than plain text (picked below).
  - Both droids rest on the folded sidebar (the chat edge): CR-0W and R4-VN.
  - Each droid can leave the sidebar and move on the page when needed, then goes back to it. CR-0W already flies to a row that needs the owner (`tools/nest/src/hero/RoamHead.tsx`, `roam.ts`), but rests on the page today.
- Folded sidebar and trips (2026-12-22, ask 20261222-123801-6fe34e): approved. `desk/desk-sidebar.webp` (moving), `desk/desk-final.png` (still). Both droids rest on the sidebar, fly to a Needs you row and return to the sidebar. The phone has no sidebar, and its Desk stays as approved.
- Tab style (2026-12-22, ask 20261222-123801-eb2566): live cells, `chat/tabs-3.png`. Name, state in words, and one cell per thing the agent follows: red failed, yellow waits on the owner, blue running. Same tabs for both agents.

# Executions
| When | Runner | Run id | Title | State | PR | Notes |
| --- | --- | --- | --- | --- | --- | --- |

