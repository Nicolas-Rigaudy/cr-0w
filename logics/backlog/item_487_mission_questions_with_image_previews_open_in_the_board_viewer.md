## item_487_mission_questions_with_image_previews_open_in_the_board_viewer - Mission questions with image previews open in the board viewer
> From version: 1.0.0
> Schema version: 1.0
> Status: In progress
> Understanding: 90%
> Confidence: 85%
> Progress: 90%
> Complexity: Small
> Theme: nest
> Reminder: Update status/understanding/confidence/progress and linked request/task references when you edit this doc.

# AI Context
- Summary: A mission gate question whose choices carry a `preview` image renders as a plain thumbnail strip in the Inbox, without the picture board (arrow keys between boards, zoom, a comment per board). Render it through the same board viewer as a `crow ask post --attach` ask.
- Keywords: nest, inbox, board, preview, questions.json, mission gate, BoardStage, Stage, arrow keys, zoom
- Use when: a mission question or a crow ask shows images in the Inbox, Desk detail or phone.
- Skip when: what an ask contains (item_469) or the answer field styling (item_485).

# Problem
- Owner, 2026-12-21 (butler): "why was that inbox question not in the usual format, no arrow keybind to switch to next image etc".
- Mission 20261218-design-pipeline-board v2 put its four boards on the choices of q1 in `outbox/questions.json` (`choices[].preview: outbox/shots/board-A.png`, ...). Its end state asked for `crow ask post --attach`; the run's notes say "core attaches images to a question row only through the `preview` of each choice".
- `tools/nest/src/screens/Inbox.tsx:226` takes the board path only when `!plain`, and `plain` is set for any `isDesign(q)` question (`designOf`). Such a question falls to `<Stage>` (`Inbox.tsx:622`, desk/phone at `:1225` `GStage`), so it gets no `BoardStage` (`InboxBoards.tsx`): no ArrowLeft/ArrowRight, no zoom tabs, no per-board comment, no decided view.

# Scope
- In:
  - S1 A mission question whose choices carry previews renders through `BoardStage` (and the zoom view), in the Inbox reader, Desk detail and phone, with one board per choice that has a preview. A choice without preview (e.g. "None of these") stays a plain option beside the boards.
  - S2 Its answer goes back through the mission answer path unchanged (`q1: pick: B. <comment>`), with per-board comments folded the same way a crow ask does ("B: comment").
  - S3 The answered state shows the decision like a crow ask board.
  - S4 Tests: a fixture mission question with 3 previews plus one plain choice; assert BoardStage renders, arrow keys move between boards, answer text matches the mission format.
  - S5 Mission brief: tell design runs that either route (choice previews or `crow ask post --attach`) shows as boards; drop the run-facing claim that only previews attach images if it lives in a brief template.
- Out:
  - The look of answer fields and pickers (item_485).
  - Ask content standard (item_469).

# Acceptance criteria
- AC1: mission 20261218-design-pipeline-board v2 q1 (answered) and a fresh fixture with previews both render in the board viewer, with arrow keys between boards and zoom.
- AC2: answering a preview question from the board viewer writes the same answer shape core expects (`crow core tick` resumes the mission with it; covered by a test).
- AC3: crow ask boards render exactly as before (existing `Inbox.boards.test.tsx` passes).
- AC4: Nest built and live: `cd tools/nest && npm run build`, the tailnet page serves the new `assets/index-*.js`, pushed to main (local/prefs/design.md).

# Notes
- Read local/owner-prefs.md and local/prefs/design.md first. Theme: gundam-dark.
- Related: item_381 (boards split out of Inbox.tsx), item_392 (board pick), item_469, item_485.
- Request: (none, owner order from the butler on 2026-12-21)
- Branch: item-487-preview-boards.

# Outcome
- Preview choices map to numeric board picks (`previewBoardsOf` in src/data/inbox.ts); plain choices sit beside the boards as buttons. The answer goes back through `missionAnswer` as `pick: <ids>. <id>: note. <comment>`.
- Answered preview questions open read-only with the decided banner.
- Mission brief tells design runs that choice previews and `crow ask post --attach` both show as boards.
- Tests: Inbox.previews.test.tsx (AC1, AC2 text shape, arrows), crow-core TestInboxPreviewQuestionTakesTheBoardPick (AC2 tick resumes), full Nest suite (AC3).
- Live q1 of 20261218-design-pipeline-board v2 lost its question data (questions.json was overwritten by a later resume-cap question), so AC1 is covered with a fixture copy of q1.
