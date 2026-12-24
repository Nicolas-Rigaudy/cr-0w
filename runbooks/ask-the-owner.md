# Ask the owner through the Inbox (`crow ask`)

For artifact-sized questions or choices that need a long answer. Small questions stay in AskUserQuestion.

## The standard (every ask)
`crow ask post` refuses an ask that breaks rules 1 to 3. Nest renders the rest the same way for every ask.
1. Title: 80 characters at most, a plain statement of the decision. The reader shows it whole.
2. `--summary`: the context the owner reads first. What this is, what was looked at (research,
   data, renders) and what is at stake. Two to four sentences.
3. A choice (`--option`) needs `--recommend N` and a reason on every option: `label::why it could
   be right, and its cost`. The recommended option's reason says why it wins.
4. Every choice offers "None of these": Nest adds it, with a field for what instead. No `--other` needed.
5. The question is one line: the decision itself. Background goes in the summary, not the question.
6. Visual picks: identify the problems on today's screen first (crops, what reads badly and why),
   then propose options that each fix them. Name the problem in the summary.

Nest shows, for every ask: the full title, Context (summary), Question, the options with their reasons
and RECOMMENDED, then None of these. Board asks add the image stage and a reason list under the strip.

## Which tool
- AskUserQuestion: one short question, three options or fewer, nothing to look at. The Inbox cuts
  long question text, so a list of items to decide goes in a questionnaire doc (doc mode below).
- `crow ask`: anything with a file to look at (renders, mockups, slides, reports, plans), a long
  answer, more than four options, or the owner away from the terminal (Nest on the phone).
- Nest is up when `systemctl --user is-active --quiet crow-core` succeeds. When it is down, fall back
  to `bin/crow-compare` + `bin/crow-open`, then AskUserQuestion.
- Keep the file in the vault (Research or Drafts) and name its path in the question, so the owner can
  find it again after answering.
- Repo sessions post with `--project <registry name>`, so the row carries the repo.
- Post, then run `crow ask wait <id>` in the background and go on with other work.

## Wait less, wait cheaper
A session idle on an ask keeps its prompt cache for 1h (5 min on older sessions). An answer after
that re-reads the whole context at the cache-write price. Nest shows the mark on the Desk row and
on the ask card: `cache hot 23m · 114k · resume $0.91`, or `cache cold` once it cooled.
- Batch: gather every open question of the task into one ask, not one ask per step. Several
  decisions go in one questionnaire doc (doc mode below).
- Keep working: after posting, carry on with every part that does not depend on the answer. Stop
  only when nothing independent is left.
- Long waits compact: core types one `/compact` into the terminal of a session whose ask stays open
  past `ask_compact.after` (default 45m) while its context is above `ask_compact.min_tokens` (default
  60000) and its cache is still hot. It types through `crow-screen keys` (tmux or kitty), never the
  cdx channel: a channel message reaches the model as text and a slash command there does not run.
  Only a session at its input line (idle, no dialog open) and unchanged for 10 minutes gets it.
  A draft left in the input line is not detected.
  Every open ask of that session is marked (`compacted.state` sent, shared or failed), never retried.
  Thresholds live in `local/core.yaml`:
  ```yaml
  ask_compact: {after: 45m, min_tokens: 60000}   # off: true turns it off
  ```

## Recipes
- Design pick: one `--option` and one `--attach` image per board, same order (see Visual choices).
- One slide or render to OK (weekly slide, a single screen): attach the PNG, no `--option`. Nest shows
  the picture with Approve, Ask for changes and Reject; the general note carries what to change.
- Report, spec or plan to review: attach the `.md` or `.pdf`, no `--option` (see Doc review).

## Post and get the answer
```bash
crow ask post --title "Short title" --summary "What this is, what was looked at, what is at stake" \
  --question "The question" \
  --option "label::why it could be right" --option "label::why it could be right" \
  --recommend 1 [--multi] [--attach /abs/file ...] --project <project>
crow ask wait <id> --timeout 1800   # prints the answer JSON once picked
```
- The ask shows in `crow inbox list` and the Nest Inbox as a row of kind `ask`.
- The owner answers in Nest. Core stores the answer on `local/state/asks/<id>/ask.json`, then sends
  `Answer to ask <id> (<title>): <answer>` to the asking session with no `from` label. The approval
  guard reads it as the owner's words.
- Run `crow ask wait` in the background right after posting. It returns the answer even when live
  delivery failed or the session was closed.

## The question of an ended run
- A background run whose last signal is a question gets one Inbox ask when it ends. Core files it with the
  text, the options, the default and the files. A run that ended more than 48 hours ago files none.
- The run gives the options: `crow-signal question "text" --record "label::why" --start "label::why"
  --default 1 --file /path`. Without options the owner picks "Keep the default" or "Go ahead".
- By hand: `crow ask post --run <run id> ... --start N`, where option N starts work. A question that already
  has its ask gets that ask back, never a second one. `crow ask cancel run:<run id>` drops it.
- Every option says "Only records." or "Starts a fresh run." before the pick. An answer in the owner's own words only records.
- Each answer becomes an Executions row on the linked item (runner `inbox`).
  In a personal project core commits the row alone: on the run's branch while its worktree holds commits off main,
  else on main. During a landing of the project it waits, and the fresh run with it. A starting answer also launches one fresh
  run, once. Its prompt holds the question, the answer, the item and the files, never the old transcript. It works in
  the old run's worktree when that one still holds commits off main.
- No room or no account: core tries again for 24 hours. Any other refusal shows on Desk as "Answer not started".
- The dispatch gate still refuses mail, posts, work pushes and int/prod infra: the answer is no approval for them.
- Without an answer the default stays and nothing starts.

## Visual choices: attach one image per option
- Every mockup or render pick goes here, never AskUserQuestion. Post, then `crow ask wait` in the background.
- Two or more image attachments (`--attach` png/jpg/webp/svg, in option order) put the ask on the
  Nest board stage. Image n is option n: keep `--option` and `--attach` in the same order.
- Laptop: every board shows as a card, two side by side, three or four in a grid. A click on an
  image opens the zoom view (letter tabs, arrows, Fit and 1:1 with drag to pan, Esc or Close).
- A click on a card selects it (a click on another card swaps the pick). Each card has its own
  comment field. In zoom, tabs only navigate and "Pick X" plus the comment sit in a row under the image.
- The general note sits in the reader foot with a summary and Approve and send. Nothing leaves
  before Approve. A comment on a board left unpicked joins the general note as "X Label: text".
- Once answered, the ask shows a decision banner (letter, label, time, surface, comments, note) and no pick
  controls. It stays readable from Done today and after a reload. A changed answer needs a new ask.
- Phone: read only. An A-D segment shows one board, a tap zooms, picks happen on the laptop.
- Export boards at real size (e.g. 2000px wide): zoom shows the file's own pixels.
- "None of these" shows on every board ask: never add an option without an image for it.
- Mockups use the theme the owner is in (Gundam dark today) and real screen shots, not wireframes.
- Check: `node scripts/ask-boards-check.mjs <vault out dir>` in `tools/nest` walks the flow on fixtures.

## Doc review: attach a Markdown or PDF file
- Attach the doc (`--attach /abs/report.md` or `.pdf`) and leave out `--option`: the ask opens in doc
  mode. Several docs show as tabs. HTML docs do not render yet; send Markdown or a PDF.
- The owner comments on any paragraph (Markdown) or page (PDF), then picks Approve, Ask for changes or
  Reject. The answer reads:
  ```
  Changes requested.
  1. "<quoted paragraph, 70 chars>": <comment>
  2. report.md "<quote>": <comment>      # file name only when comments span several docs
  3. spec.pdf page 2: <comment>
  Note: <general note>
  ```
- Act on each numbered line against its quote; the quote is the paragraph's first 70 plain characters.
- A mission report row answers with its own gate verbs (ok/msg/abandon) and the same text.

## Show an image in a chat reply (no ask needed)
- Put the absolute path of a png/jpg/webp/gif/svg on its own line, bare, in backticks, or as
  `![alt](/abs/path.png)`. Nest shows a thumbnail in the session chat; a tap opens a viewer with
  Fit and 1:1. A path inside a sentence stays text.
- Core serves only files under the vault crow folder, session scratchpads (`/scratchpad/` under
  the Claude temp dir) and registered repos and their `.wt/` worktrees, owner only (`GET /api/image`).
  Anything else shows the path as text. Save renders the owner should see in the vault.

## Live delivery needs a cdx channel
- Core sends with `cdx send <account> --pid <CDX_AGENT_PID> --stdin`. The asking session needs a cdx
  channel: `cdx send <account> --pid <pid> --status --json` must report `"mode": "channel"`.
- `No remote-control launch of <account> with launcher pid <pid>`: the session was started without a
  channel. The answer is kept on the record (`delivery.state: kept`) and `crow ask wait` reads it.
- Outside cdx (`CDX_SESSION_NAME`/`CDX_AGENT_PID` unset) no session is recorded; only `wait` works.

## Check one ask
`crow ask show <id>`, `crow ask list [--all]`, `crow ask cancel <id>`. The `delivery` field of the
record says `sent` or `kept` with the cdx error.

## Gotcha
- Channel messages can show up out of order in the session's context. Before treating an answer
  as unexpected, compare the record's `answered` time with the transcript's `queued_command` time.
