# Design canvas: add boards without losing the owner's layout

A "Design" artifact (canvas) holds boards as `project/<name>.dc.html`, indexed by `project/canvas.json`.
The owner moves boards in the browser, so the published index is the truth, never the local copy.

## Index format (v3)

- `boards`: `{"<name>.dc.html": {x, y, w, h, title}}`. Keys have no `project/` prefix.
- `order`: list of board keys.
- `notes`: `{id: {fill, w, x, y, text}}`, `noteOrder`: list of ids.

Each board keeps the `<script src="./support.js">` line and the `data-dc-script` block with `$preview` width and height.

## Steps

1. Generate boards with a script (copy a base board, swap CSS or colors with string replaces, set `<title>`). Run Python with `-I`. Keep generators in the scratchpad, not in the repo.
2. Count `<div` and `</div>` after any structural edit; an unbalanced tag breaks the board.
3. Publish one board per call: Artifact publish with `url`, `root` = the local canvas folder, `file_path` = absolute path of the board, `files {"project/X.dc.html": "project/X.dc.html"}`. Several calls can go in parallel.
4. Right before touching the index, read the live one: Artifact read with `path: project/canvas.json` and an `out_dir` (e.g. `<canvas>/live`).
5. Merge only your boards and notes into that live file (check for overlaps with existing boxes), write it to `project/canvas.json`, publish it the same way.
6. Never overwrite an original board: new ideas are copies with a new name, placed next to what they change.
7. One publish can carry `file_path` = the index plus a `files` map of several boards. A `null` value in `files` removes a retired board; drop it from `boards` and `order` in the same publish.
8. Second theme from the first: map CSS classes, colour tokens and fonts in one converter script, and keep terminals in a monospace face. Keep the generators and a copy of the boards in the vault next to the design notes before the session ends: the scratchpad is wiped.
9. A nav change (new tab, renumbering) touches every board and the notes that cite tab numbers. Apply it to all of them in one pass.
10. Do not verify with screenshots. Open the link with `bin/crow-open <url>` (real browser).

## Phone and foldable screens

1. Ask the owner for the CSS viewport of each screen (outer and inner on a foldable). Draw boards at that size, not at a preset.
2. A small cover screen shows one thing per tab. Use glance tabs: a tab strip, one short list or count per tab, one action. Full lists stay on the large screen.
3. A large inner screen reflows to two columns. Never stretch a phone layout across it.
4. After the owner approves the layout, run the `better-interface` skill on every board and apply the fixes in a script. Then derive the second theme with the converter from step 8.
5. Web boards (laptop size) get the same pass. Usual fixes are dim text raised to 4.5:1, dimmed rows coloured instead of faded, a danger outline on destructive buttons, a hit area of at least 24px on small controls, tabular numbers on counters and a `:focus-visible` ring.
6. Boards are static. Write what they cannot show (real buttons and links, aria labels, a drag alternative) as build notes in the spec. Mark rendering, fit and keyboard checks as not verified.

## Showing choices

Draw every visual option as its own board beside the original, add a blue note naming the boards, then export the boards and ask with `crow ask`, one board per option (runbooks/ask-the-owner.md). Say when the data is invented.

## After decisions

Update the spec, its vault mirror and the Logics items that cite it before reporting done. Keep names of private data (accounts, MR numbers) out of generic files: the pre-commit check rejects them.
