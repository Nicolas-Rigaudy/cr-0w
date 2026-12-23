# Long sessions

Cache reads on a long context are most of the spend: Opus turns above 150k tokens of context cost about half of all spend in the 14-day audit (see `cost-audit.md`).

## Hub: automatic handoff (item_339)
- `crow hub` turns cdx's automatic Claude handoff on for the hub account (`crow-accounts handoff <name>`): `cdx config <name> handoff on` and `handoff-threshold` set to the percent of the context window that reaches 120k (60% of 200k). `CROW_HANDOFF_TOKENS` changes the target, `CROW_HANDOFF=off` skips it.
- cdx hands off only inside tmux. From a plain terminal `crow hub` opens the hub in tmux session `crow-hub-<account>` (or attaches to it). `CROW_HUB_TMUX=off` skips it.
- cdx reads the context use from its own status line record. `crow-accounts handoff` routes the profile's status line through `bin/crow-statusline`, which feeds that record and still prints claude-hud.
- At the threshold, once idle, cdx asks the hub (sender `cdx-handoff-*`) for a handoff note. The hub writes the /wrap inventory there and starts nothing new. cdx then restarts Claude in the same pane on that note.
- First prompt after the restart: the `crow-ctx handoff-hook` (UserPromptSubmit) copies the note to the vault `Handoffs/` folder, puts one `Hub handoff HH:MM` line under `## Crow` in Open Threads and logs it. The new session folds the note's open items into Open Threads. By hand: `bin/crow-ctx handoff-file <note>`.
- One launch per profile hands off at a time (cdx lock): the hub, started first. Repo sessions keep /wrap.
- The cap, the warning and the manual split below are the fallback: repo sessions, and a hub outside tmux.

### Only the hub hands off (item_450)
- cdx reads `handoff on` per profile and has no per-launch switch. Once `crow hub` turns it on, every later launch on that profile would get it too.
- Only `crow hub` arms it. Every other crow launch (`crow open`, `term`, `handoff`, crow-core `session_new`, Nest start) goes through `bin/crow-handoff-guard`. The guard holds the profile's handoff lock (`<cdx home>/state/remote/<account>.handoff.lock`) while cdx starts. cdx finds it taken and starts that session without a handoff. The guard lets go once cdx wrote its `<account>@<pid>.channel.json`, when the session exits, or after 300s (`CROW_HANDOFF_GUARD_TIMEOUT`).
- A live hub holds the lock for its whole life, so repo sessions on its account never hand off. The guard then does nothing.
- Threshold: the hub's status line (`crow-statusline`, only in the launch that holds the handoff) writes its window size to `<profile home>/.crow-handoff-window.json`. The next `crow hub` sets the percent from it. Without it the default is 200k (60%): a 1M hub hands off late, never in a loop. The profile-wide `.cdx-context.json` is not used, as a repo session with a bigger window writes it too.
- Gaps: a plain `cdx <account>` started outside crow is not guarded. A hub restart in the few seconds a guarded launch holds the lock comes back without a handoff (restart it with `crow hub`). A profile on cdx's own status line (not chained through crow-statusline) always gets the 200k default.
- cdx change that would remove the guard: a per-launch handoff switch and threshold (flag or env) that the handoff restart keeps. Then `crow hub` passes it and the profile config stays off.

## Limits
- Cap: auto-compact window at 200k tokens (150k until 2026-12-22: Opus 5.6 summarised every 10 calls or so; it fires about 33k below the window) in every allowed cdx profile (`env.CLAUDE_CODE_AUTO_COMPACT_WINDOW` in the profile's `settings.json`).
- Shell output: 8,000 characters per result in every allowed profile (`bashOutputMaxChars` in `settings.json`, item_504). Override with `CROW_OUTPUT_CAP`.
  - A longer successful output is saved to the session's `tool-results/` folder. The session gets a 2 KB preview and the path, and reads or searches that file.
  - A failing command gets an excerpt of the cap size and no file: run it again into a file when the rest matters.
  - The setting replaces `BASH_MAX_OUTPUT_LENGTH`. The Claude Code default is 30,000 and values clamp to 4,000-128,000. The Read tool has its own limit.
- Core tools `brief`, `usage`, `children` (butler, supervisor): under 6 KB by default. `id` gives one row in full, `part` with `full` a whole list, `offset` the next page. Nest reads `/api/state/*` and is not concerned.
- Warning: 120k tokens. Override with `CROW_CTX_WARN` and `CROW_CTX_CAP` (read by `crow-usage` and `crow-ctx`).
- Context size is the last turn's input + cache read + cache write tokens of the session itself (subagents excluded).

## Set and check the caps
- `bin/crow-ctx cap check`: one line per allowed profile with both caps, exit 1 when one is missing or differs.
- `bin/crow-ctx cap apply`: writes both settings, keeps every other key, skips accounts with policy `never`. Idempotent. New sessions pick it up; running ones keep their window.
- Undo the shell cap: `CROW_OUTPUT_CAP=30000 bin/crow-ctx cap apply` puts the Claude Code default back.
- Run `cap apply` again after adding an account.

## Where the warning shows
- `bin/crow-ctx` (text), `--json`, `--brief` (one line per live session, empty when none).
- `crow-usage --json`: `context_tokens` and `context_level` (`ok` | `warn` | `over`) per session.
- `crow deck` Usage tab: a live session today past the warning gets a yellow `▲` (red past the cap) and `NNNk ctx` before its title.
- The brief lists them under "Needs you".

## Compact only when it pays (levers 9, 10)
- The base load (system prompt, tools, CLAUDE.md, 20-60k) reloads in full after any compaction. Compacting a small session costs more than it saves.
- `bin/crow-ctx restarts --project <name> --since <ISO> --last 5 --parts`: tokens each summary made a session write
  again, from the transcripts, and the median per part (skills, instructions, tool names, connectors, agents, summary,
  kept messages). Parts are characters divided by 2.43, the median of 38 Opus 5.6 restarts on 2026-12-22.
- `bin/crow-ctx advice [--json]`: every live session past 65k with `compact_advice`:
  `compact` past 65k while the cache is warm, or past 125k once it expired; `reload` between the two when cold (just continue or close; do not compact); `none` otherwise.
  `crow-ctx --json` rows carry the same field. Thresholds: `CROW_CTX_HOT`, `CROW_CTX_COLD`.
- Cache TTL per session: 1h when it wrote 1h cache (this hub), else 5 min. `CROW_CACHE_TTL_MIN` overrides.
- Idle nudge: a Stop hook (`crow-ctx idle-hook`) in every cdx profile's user settings arms one watcher per interactive session (headless runs, entrypoint `sdk-*`, are skipped). A session past 65k with a 1h cache that stays idle 50 min gets one desktop notification: "/compact <what to keep>, or close it". The next turn re-arms it. Nothing is sent into the session.
- The hook lives in the hub's `.claude/settings.json`, so repo sessions do not get the nudge yet.

## When to wrap
- A session is listed, or a topic just closed.
- Run `/wrap`, then `/clear` or start fresh. Do not push on to a second topic in the same context.

## Scope the rest
- One session, one end state: a result you can name in one line and check (an MR opened, a test green, a doc written).
- List what is left, cut it into pieces that each fit that rule, and start each with `crow handoff <project> --task "<one piece>" --end-state "<its result>"`.
- Pieces that touch different repos or different files go in separate handoffs.
