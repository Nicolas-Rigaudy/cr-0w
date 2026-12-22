# Design sessions

Image-heavy sessions hit the 150k auto-compact cap fast. The cap stays. The workflow
keeps every decision outside the context and keeps images small.

## Start
- The design skills and the figma/playwright MCP servers are off in the hub (they cost
  about 3.8k tokens on every call). Turn them on at the start of a design session:
  `/plugin enable crow-design@crow`, then `/reload-plugins`. Skills show as `crow-design:<name>`.
- Turn it off again before the session goes back to hub work: `/plugin disable crow-design@crow`.
- The plugin is built from `skills/ext.list` by `bin/crow-skills-ext link` (vendor/plugins).

## Size of a session
Better input means better output. Ask early, draw small.
- One session draws one part or one view, at one screen size.
- Two to four short questions to the owner before the first render, with a few reference crops.
- One board per option. The owner can judge it in under a minute. No sheet of every state.
- One self-check with one fix pass, then show it with the small faults listed. No reviewer rounds.
- Other screen sizes and edge states come after the look is approved.

## Plan before drawing
Learned from a pass where most boards were rejected.
- Ask what the page is for and what the owner does there before the first board.
- List today's functions from the live page. Tick each one on the board.
- Write a brief per session: goal, decided, rejected in the owner's words, references, real data, first questions, done.
- A reference is a page that was opened, with a crop or link and one line on what to take. A search summary is not one.
- "Approved" with a complaint in the note is a rejection.
- Shared parts and the frame of a page come before the parts that use them.
- Give each session item `> Gate: owner` and a `# Dependencies` section, so autopilot leaves it alone.
- Run the theme check (see Theme check), then look at a zoomed crop of each part: side lines, glow, corner shape, text size, two buttons per row, nothing redrawn unasked, nothing shown twice.
- Plans and question sets for the owner go to the Inbox as a doc (`crow ask post --attach`).

## Theme check
Run it on every board before the owner sees it, from the repo root:

`node tools/nest/scripts/board-check.mjs <route> <inject.js,...> --root=<board selector> --out=<board.png>`

- It opens the fixture Nest headless in gundam dark, injects the board files in order, and prints theme faults, then layout findings.
- Faults: `SIDE-LINE`, `GLOW`, `CORNER`, `TYPE`, `COLOUR`, `FONT`, `BUTTONS` (more than two in a row). Exit 1 when one is left.
- `--root` limits it to the board, e.g. `--root=.c8`, and every fault inside counts. Use it whenever the board has its own element.
- Without `--root` (a board drawn into a live page), a fault the live page already has on the same kind of element is printed as `live:` and does not fail the check. Read those lines: a new element of a known kind lands there too.
- Exit 2: the files changed nothing on the page, no element matches `--root`, or vite did not start (its output is printed).
- An accepted fault goes in a JSON file passed with `--except=<file>`: `[{ "rule", "match", "why" }]`. Example: `tools/nest/fixtures/board-exceptions-desk-d4.json`.
- Several boards at once: give each its own `--port`.
- It does not see inside a canvas, an image or an svg, and it does not judge layout or hierarchy. Those stay by eye.
- `scripts/board-audit.js` holds the in-page checks (`window.THEME_AUDIT`, `window.AUDIT`). After a change to it: `node tools/nest/scripts/board-check.mjs --self-test`.

## Notes file
- One `design-notes.md` per design item, in the item's vault research folder
  (`crow-state path research`/<topic>/<item>/).
- Sections, in this order: `## Decided`, `## Rejected`, `## Open`, `## Files`.
- Update it right after every owner answer, before the next render.
- Decided items are final. Never ask them again.

## After a compaction
- The project `SessionStart` hook (matcher `compact`) runs `bin/crow-design-notes hook`.
  It finds the last `design-notes.md` the session wrote (Edit/Write) and prints it into
  the fresh context (up to 8k chars). A session that only named or read one gets nothing.
- Check by hand: `bin/crow-design-notes find <transcript.jsonl>`.
- A new session on the same item reads the notes file first.

## Images
- Never read a full 2x screenshot back. Crop and downscale first:
  - `bin/crow-crop IMG --region WxH+X+Y --width 600`: one crop (source pixels).
  - `bin/crow-crop --sheet A.png B.png C.png [--region ...]`: options side by side,
    labelled, at most 800px wide. One read instead of three.
- At most 2 images per reply in the main session. One reply that opened 10 screenshots added 37k tokens (2026-12-22).
- Board checks (many screens, golden images) go to the `cr-0w-verifier` agent: it returns PASS or FAIL per criterion and keeps the image tokens out of the session.
- Output goes to `local/state/crops/`.
- Zoom crops for contrast checks stay small too (`--width 400`).
- The owner compares full-size options as a `crow ask` with one board per option (runbooks/ask-the-owner.md), not in the chat. `bin/crow-compare` pages are the fallback when Nest is down.

## Renders
- Render through scripts (`runbooks/nest-screenshots.md`, `runbooks/headless-webgl-render.md`).
  Never paste large render sources into the conversation.
- Keep render sources in files; edit them with small diffs.

## Split
- Past about 100k in a design session: update the notes file, then `/wrap` and start
  fresh from the notes and the item.
