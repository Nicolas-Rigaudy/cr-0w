# Motion iteration: build, record, compare, ask

Loop for any Nest animation (page entry, page change, shared primitives, screen effects).
Goal: see and judge every pass yourself against the approved reference before the owner does.
Scripts live in `tools/nest/scripts/`. Run them from `tools/nest`.

## The loop
1. **Reference.** Record the approved Lab effect exactly as the Lab plays it:
   `node scripts/lab-reel.mjs <out> <labId> --theme=gundam [--until=3000]`.
   - It picks the theme's own cell. Lab rows show every theme side by side.
   - It replays the effect by toggling calm mode, so the first draw is held and seeked.
2. **Candidate.** Record the real app with the motion preview on:
   `node scripts/page-reel.mjs <out> --themes=gundam [--size=laptop|cover]`.
   - It writes `entry-*` and `change-*` clips (webp, gif, k1-k3 stills).
   - It also writes a `-timeline.json` per clip: every animation with its target, rect, delay, duration and keyframes.
3. **Check.** `node scripts/motion-check.mjs <out>/*-timeline.json`.
   - Fails (exit 1) when a construction line is drawn twice on the same edge (within 24 px).
   - Warns when a box is plotted before its own lines.
4. **Compare.** Put the reference and candidate side by side at the same timestamps:
   `python3 scripts/motion-compare.py OUT.png --ref REF --cand CAND --cand-crop x,y,w,h --step 150 --until 1800`.
   - REF rows are labelled in yellow, NEW rows in cyan, at the same ms.
   - Crop the candidate to a region about the size of the reference. 1 px lines vanish when a 1440 px page is scaled down.
5. **Look.** Read the sheet frame by frame and write down each layer's start time in both (lines, frame, fill, content). Fix the code and go back to step 2 until they match.
6. **Final-state check.** Look at the last frame at full scale (a crop zoomed 2-3x):
   - no leftover lines;
   - no see-through panels;
   - no artefacts.
   If something looks wrong, open the page live with the preview on. If it is clean there, the bug is in the recording, not the app.
7. **Ask.** Use one clip per verdict ask:
   `python3 scripts/clip-join.py <out>/system-vN-<theme>.webp entry.webp change.webp`.
   - Give it a unique file name per version.
   - Copy it to the vault design folder.
   - Post with `crow ask post ... --attach` (see ask-the-owner.md).

## Rules learned the hard way
- **Copy the reference literally.** When the owner says "like W1", port W1's layers, timings and colours, and add nothing new. Read the Lab source of the effect before writing code.
- **Seeked recording only.** Realtime browser video drops frames, so its timings are wrong.
  - The reels pause every animation and seek it at 30 fps.
  - Once the clock passes an animation's end, it must be `finish()`ed. A paused, inactive animation falls back to its CSS (e.g. a line's resting opacity) and leaves ghosts that the real app never shows.
- **Lossless webp.** Lossy animated webp leaves block ghosts from earlier frames on flat panels. The reels encode lossless (about 1-3 MB a clip).
- **Dark mode.** Clips are shown in dark mode. page-reel stops if the page is light.
- **Two images in an ask are two options.** With two or more image attachments, the Inbox shows a board per option (image n = option n). For a Keep / Not yet verdict, join the clips into one with `clip-join.py`. Otherwise the second clip reads as a rival design.
- **Name what each clip is** in the question text: what plays first, what plays second, which version.
- **Never ship motion live unasked.** It stays behind `?motion=preview` until the owner says so.
- **Record design decisions** in the session's `design-notes.md` after every owner answer.
- **Port every theme at once.** When porting a reference, diff each theme's branch against the reference source (colours, start opacity, timings) in one pass. Gundam took six rounds and cyber still carried a v1 colour (accent instead of `--c-w`) that nobody had checked.
- **Real pages nest pieces; the Lab does not.** Effects that compound on nesting (filter brightness, opacity, masks) must be applied to the outer piece only. Shared edges are drawn once (24 px dedupe). Look at the frame where the beam or plot crosses a nested card at full size.
- **Rule out the pipeline first.** Before blaming the design, check theme mode, encoder ghosts and how the ask renders attachments. Three of six rejections were partly pipeline bugs (light mode, lossy ghosts, two attachments read as two options).
- **Port the Lab piece's look, not only its path.** Lab pieces are framed, opaque boxes; live rows are bare text. Copying only the keyframes made gundam rows read "lacking compared to the render". While a piece moves, give it the reference frame (outline) and an opaque body above its neighbours.
- **The owner is not the comparison tool.** No ask goes out before `motion-compare` against the reference and a full-size look at the frames where layers overlap.
