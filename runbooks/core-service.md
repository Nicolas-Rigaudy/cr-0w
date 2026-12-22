# Core service (state API and Nest over the tailnet)

`crow-core serve` serves the read and action API under `/api` and the built Nest at `/` on one origin.

## Install and check
1. `cd tools/nest && npm run build` (core serves `tools/nest/dist`).
2. `bin/crow core install`: writes `~/.config/systemd/user/crow-core.service` under the real home (cdx sandboxes HOME), enables and restarts it, runs `tailscale serve --bg --https=443 http://127.0.0.1:8787`.
3. Linger keeps the unit up after logout: `loginctl enable-linger <user>` (install prints the hint when it is off).
4. `bin/crow core status`: unit state, listen address, socket, Nest dir, `tailscale serve status`.
5. After rebuilding the binary (any `bin/crow core|mission|inbox` call rebuilds when Go sources are newer): `bin/crow core restart` (see Restart). Embedded files (`internal/butler/persona.md`) do not count: after editing one, run `go build -o crow-core .` in `tools/crow-core` first.

## Restart
- `bin/crow core restart` asks core over its socket. Core restarts itself once no butler turn, butler background command, supervisor turn, landing or start of a queued run is under way. With nothing running that is at once.
- When it has to wait, the command prints what it waits for and returns. The butler can call it from its own turn: the restart comes after that turn. `journalctl --user -u crow-core` shows `restart waits up to 15m0s for:` then `restarting`.
- The wait ends after 15 minutes (`restartWait` in `tools/crow-core/restart.go`). Core then does not restart: it lets landings and supervisor turns start again, and names what it waited for in the journal and in `bin/crow core status` (`restart given up at ...`). A butler background command that never ends is the usual cause: end it, then ask again.
- A second ask joins the wait and does not extend it. A `restart now` that fails ends the wait.
- While it waits, no new landing starts (a tap on Land answers 409), no queued run starts and supervisor events stay queued. The butler still answers. The journal names the runs the land tick leaves for later (`land: not started while a core restart waits:`), and `bin/crow core status` shows `restart waits for:`.
- `bin/crow core restart now` does not wait. It first prints the work it cuts.
- An owner message sent in the last moment before the stop stays in `unread.json`, and the next core sends it.
- Landing checks run in their own systemd scope, `crow-land-<worktree hash>-<core pid>-<n>.scope`. After `restart now` the check goes on, but its result is lost and the landing has to run again. The next landing of that run first stops the old check.
- A core built before item_542 has no `/api/restart`. The command refuses to restart it without `now`. `bin/crow core install` prints the same hint and goes on: the new binary runs after `restart now`.
- `systemctl --user restart crow-core` skips the wait for the butler and landings. Do not use it.

## Access rules
- TCP `127.0.0.1:8787` needs the `Tailscale-User-Login` header equal to the owner login. tailscale serve sets it for tailnet requests. The login comes from `serve.owner_login` in the config, else from `tailscale status --json`.
- Unix socket `local/state/core.sock` (mode 0600) is trusted: no identity header.
- Non-GET requests need `X-Crow: 1` and a same-origin `Origin`. No CORS headers, ever.
- Artifacts: only regular files under the mission's `outbox/`, within the kind's per-file cap; anything else is 404.

## Probe
- `curl -s --unix-socket local/state/core.sock http://x/api/state/inbox`
- `curl -s https://<host>.<tailnet>.ts.net/api/state/inbox` from any tailnet node of the owner.
- `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8787/api/state` answers 403 (no identity).
- Repeat with `If-None-Match: <etag>`: 304 until the store version moves.

## Actions (Nest writes)
- `POST /api/missions` (201, body `{kind, project, goal, end_state, autonomy?, key?, gates?}`): dispatch, same as `crow mission new`.
- `POST /api/missions/<id>/answer` (body `{item?, verb?, text?, version}`): `version` is the mission version the owner answered; a stale one is 409 and writes nothing.
- `POST /api/missions/<id>/continue`: a mission paused by its budget goes back to the queue, its next run on twice the mission budget.
- `POST /api/missions/<id>/stop`, `/cancel` (body `{reason?}`), `POST /api/inbox/<item>/hide`.
- `POST /api/missions/<id>/steer` (body `{text}`): a note the mission reads once, mid-run on a fresh run or else at the start of the next round. `steer.jsonl` holds the notes, `steer.read` how many were shown. `/note` stays in every later brief instead.
- Ids are exact (no prefix match). Errors: 400 bad body, 404 unknown, 409 wrong state or stale version.
- Each action writes an `action` event `{action, surface, ...}` with `actor: owner`; Nest uses surface `nest`, the CLI `cli`. CLI and API call the same `mission` functions.
- CLI twins: `crow mission new|cancel|stop <id>`, `crow steer <id> "text"`, `crow inbox answer`, `crow inbox hide <item>`.
- AFK decisions: the latest `local/state/afk/summary-<date>.json` gives one open `choice` row per decision (id `afk:<date>:<project>:<n>`, source `afk`). `GET /api/decisions/<id>` answers the decision and its question; `POST /api/decisions/<id>/answer` (body `{option, note?}`, option is the 1-based number) appends `picked` to `decisions-<date>.md` under `## Answers from Nest`. Hide appends `hidden`. The file is the state: an answered decision stays answered after a restart. 400 bad option, 404 unknown or older summary, 409 already answered.
- Probe: `curl -s --unix-socket local/state/core.sock -H 'X-Crow: 1' -X POST http://x/api/missions/<id>/stop`.

## Live actions (sessions, runs, mail)
- `POST /api/sessions` (body `{project, account?, prompt?}`): `crow term --on-busy fail` with `CROW_TERMINAL=headless`, account forced through `CROW_ACCOUNT`. The session runs in a detached tmux session (own systemd scope, survives a core restart); the reply and the agent row carry `tmux`. A first start in a project can stop on Claude's "external CLAUDE.md imports" dialog: the row shows with state `setup` and the dialog is answered in the Nest Terminal tab (or `tmux attach -t <name>`).
- A session started headless carries `CROW_TERMINAL=headless` in its own env, so a `crow handoff` or `crow term` it runs also opens headless in Nest instead of a kitty window. Sessions started before 2026-12-01 lack it: export it by hand there. A headless start never asks cdx's "second session on this account?" (nobody sees it): `--on-busy ask` becomes `allow`.
- `GET /api/items/<project>/<ref>/prompt`, `POST /api/items/<project>/<ref>/start` (body `{account?}`): `crow-start-item`. The ref is a backlog ref or its id (`item_330`). Prompt answers the exact text a start sends, for the Nest Start sheet. Start runs `crow term` headless on that prompt like `POST /api/sessions`, then marks the item In progress (and places its request in Now once `crow-roadmap` exists). A closed or unknown item is 409.
- `POST /api/sessions/<id>/resume` (body `{account?}`): resumes a row of the `sessions` section (limit-cut sessions) in its own cwd, headless like a start (`cdx resume <account> --project <cwd> --conversation <id>` in tmux); the reply carries `tmux`.
- `GET /api/sessions/<pid>/screen`, `POST /api/sessions/<pid>/keys` (body `{keys:[{key}|{text}]}`), `POST /api/sessions/<pid>/resize` (body `{cols 20-400, rows 5-200}`): `crow-screen` over the pid's tmux pane, else its kitty window (`kitten @ get-text --ansi`, send-text/send-key; a kitty window keeps its size), for the Nest Terminal tab. Interactive sessions only: 409 for a background run or a call refused, 502 when tmux or kitty fails. Not logged to actions.jsonl (keystrokes and screens stay out of the log).
- Dispatched runs (`crow-runs dispatch`, missions included) and their notifier start in their own systemd scope when crow runs under a unit (`crow_term.own_scope`), so a core restart leaves them running.
- `POST /api/sessions/<pid>/send` (body `{text}`), `/interrupt`, `/stop`, `/attach`: `crow-focus --pid`. Attach focuses the kitty window holding the pid, else opens kitty on `tmux attach`; closing it leaves the session running. The pid must be an agent of the `dispatch` section.
- Send delivery: a session launched with cdx remote control gets the text through the cdx channel (`cdx send <account> --pid <launcher>`), even while a dialog is open. Other sessions get keystrokes, refused while a dialog is open. Body `files: [{name, data}]` (data base64, at most 8 files of 20 MB, body 32 MB) attaches files: core writes them to `/tmp/crow-send-*`, crow-focus passes `--file`, cdx copies them into its upload directory and appends their paths to the message. Files need the channel (refused otherwise). `crow-focus --pid P --status` says whether a session has the channel.
- Remote control setup: `cdx set <account> --remote-control on` (the allowed accounts; a shared account asks first), then relaunch the session. `cdx config send-uploads <dir>` once (here `local/state/send-uploads`). Every launch shows Claude Code's "Loading development channels" warning: cdx confirms it in tmux, in kitty press Enter once. Owner sends carry no `--from`; an agent send uses `--from <label>` and the session treats it as an agent message. Interrupt stays on Escape (cdx can only interrupt in tmux).
- `POST /api/sessions/<pid>/answer` (body `{prompt, option, confirm?}`, option `allow` or `deny`): `crow-prompt answer`. 409 when the agent no longer waits on that prompt id. Allow on a work push/MR needs `confirm` equal to the exact prompt text (409 otherwise), is 409 when the text was too long to keep whole (`truncated`), and is 403 over the unix socket: only the owner's tailnet login allows it, from Nest. Agents cannot run `crow-prompt answer --option allow` (risky-actions `approve`, owner only). The prompt comes from the `crow-prompt hook` PermissionRequest hook.
- `POST /api/dispatch` (body `{project, label, prompt, model?, account?}`): `crow-runs dispatch` with a temp prompt file, `--account` when one is named (never-accounts are 400). Full slots are 409 before anything runs.
- `POST /api/dispatch/<run>/stop`, `POST /api/dispatch/<run>/retry` (a `finished` run of the `dispatch` section: `crow-runs retry`, same prompt, account and worktree, 409 when the slots are full), `POST /api/dispatch/<run>/continue` (a run its budget cut: `crow-runs continue`, same conversation, twice the budget), `POST /api/dispatch/<run>/dismiss` (a `finished` run: `crow-runs dismiss`, the run leaves needs and stays in history), `POST /api/today/<id>/done`, `/snooze` (Outlook flag only).
- Scheduled starts: `POST /api/schedule` (body `{project, ref | prompt, title?, when, at?, account?}`, `when` is `tonight` or `daily`, `at` is `HH:MM` for daily) saves a start with its expected start `next`. Tonight is the start of the AFK window (`local/schedule.json` `{"afk": {"start": "23:00", "end": "07:00"}}`, those are the defaults), or now while the window is open. `GET /api/schedule` lists the window and the pending starts, soonest first. `DELETE /api/schedule?id=<id>` cancels one (404 unknown). The core tick hands each due start to `crow-runs dispatch` (`--context afk` for tonight, `--logics <ref>`, `--account` when named): a tonight start then leaves the list, a daily one moves to its next day (once, even after missed days). A refused dispatch keeps the start with `last_error` and retries next tick. State: `local/state/schedule/starts.json`, handed-over starts in `queued.jsonl`.
- Each route refreshes the section it checks first. A failed refresh is a stale view: 409, nothing runs. Accounts with policy `never` are 400.
- Replies: 200 done, 409 refused (script code 1), 502 failed (code 2), 503 no script runner. Every POST needs the `X-Crow: 1` header (curl tests too). Every run appends one line to `local/state/actions.jsonl` with `actor: owner`, `surface: nest`.

## Butler messages and Stop
- An owner message never waits for the running turn (`internal/butler/steer.go`). During an owner turn it goes to claude's stdin at once, with a `background_tasks` control request: the command claude waits on goes on in the background, and claude reads the message there. During a core turn it cuts the turn, which runs again after the answer.
- Stop: the button in the chat, Escape in the message box, `/stop`, or `POST /api/butler/<conv>/interrupt`. A process that has not stopped after 10 s (`CutWait`) is ended; its session resumes on the next message.
- Unread owner messages live in `<conv dir>/unread.json` (`internal/butler/unread.go`), written before each send. A core start sends them again in order (`Resume`), minus those the claude session file shows as read (`sessionRead`). Clear moves them to the new chat, except a bare `stop` or `/stop`. Only the core holding `unread.lock` keeps the file. A message claude read before the restart is not sent again, even without an answer.
- The butler's shell commands move to the background after 15 s (`butlerShellEnv`). Their end opens a turn by itself.
- Progress of a message: `command_lifecycle` events (`queued`, `started`, `completed`) under the uuid core gave it.
- After a claude update, check `background_tasks` and `command_lifecycle` still answer: send a message during a 25 s command and time the reply.

## Butler answer times (item_540)
- Each settled owner message adds one line to `local/state/butler/times.jsonl` and to the core log (`internal/butler/timing.go`): `first_ms` (first words), `full_ms` (last text of the turn that answered it), `handed_ms` (first run, session or mission started, or order passed on), `tools` (calls made), `end`, `late`, `account`, `model`, `effort`. The file moves to `times.jsonl.1` at 4 MB. All times start when core receives the message. No message text: `conv` and `seq` point to the transcript.
- The last ten answers, slowest last: `tail -n 10 local/state/butler/times.jsonl | jq -s -c 'sort_by(.full_ms)[] | [.full_ms, .first_ms, .handed_ms, .tools, .effort]'`.
- `full_ms` includes work the reply did before its last line. Judge state questions on lines with `late` absent and `end` = `answered`.
- The live state (`internal/api/butler_state.go`) follows each owner message: moving, waits on the owner, failed, quiet, other inbox asks (no FYI, no ask already on a row above), quota left, queued and last launches. Counts are the true ones, rows shrink to fit 1,200 bytes (under 500 tokens). A core turn and a stop order carry none. Dispatch or sessions older than 15 s are read again. Core waits for that read, 1 s at most, only when the last one took under 1 s: `crow-runs json` takes 4 to 10 s, so its data goes as it is. The `read` line gives the age of each section; a missing, failed or switched-off one is named under `not current`. The message is in the transcript and in `unread.json` before the state is read: a stop, Interrupt, Clear or a restart in between sees it.
- Effort: `butler: {effort: medium}` in `local/core.yaml` (low, medium, high, xhigh, max; empty keeps the account's default), then `bin/crow core restart`. A core built before item_540 refuses the key and does not start: set it only once the new binary runs. Keep a lower level only if the same ten state questions stay right.

## Butler permissions
- The butler chat runs as a normal cr-0w session (item_421): `--setting-sources user,project,local` and `--permission-mode bypassPermissions` (`butler.OwnerMode`), the mode cdx permission `full` gives every normal session. The profile's user hooks and the hub's `crow-hub-guard` run as in a terminal session; their hook asks go to the permission prompt tool and wait on the owner's Allow or Deny in Nest (10 min). `butlerSettings` (`tools/crow-core/butler_cmd.go`) adds only the core tools, writes to its notes, and the guard below (matcher `*`). There is no merge deny: the guard allows a merge only in a proven personal repo and refuses the rest (item_458). `TestButlerPermissionsMatchANormalSession` keeps the parity. The first build kept `default` mode with an order-verb list: every other call still asked (AC6 failed 14/12).
- AskUserQuestion parks as a question ask (item_474): the ask in `GET /api/butler/<conv>` carries `questions`, Nest answers it with the AskDock cards and `POST /api/butler/<conv>/ask/<id>` body `{answers: [...]}` (session prompt format: option indexes or `{other, options}`). Core returns allow with `updated_input` = the call input plus `answers` (question text -> labels joined with ", "); the MCP permission tool passes it as `updatedInput`. `{allow: true}` on a question ask is 400; deny (Cancel) and expiry tell the model to ask again in plain text. Tests: `TestQuestionAskAnswers`, `TestButlerQuestionRoutes`, `src/ui/ButlerAskRow.test.tsx`.
- Forge reads a prefix cannot express go through `bin/crow-butler-guard` (PreToolUse on Bash, `forge_read`): `glab ci trace|view|get|list|status`, `glab mr view|diff|list`, `gh run view|list`, `gh pr view|checks|diff|list`, `glab api` and `gh api` GETs, each also behind `env HOME=<path>`, `HOME=<path>` or `rtk`. The guard answers `allow` for those only. Chaining, redirection, `$`, backticks, other env names and API calls with `-X` not GET, `-f`, `-F`, `--field`, `--raw-field`, `--input` or `-H` fall through and ask.
- Launch and look verbs go through the same guard (`free_shell`, owner 04/12): crow `handoff|dispatch|term|open|mission|work|doctor|report|ls|notes|usage|activity|projects|version`, `crow runs [list|report|wait|stop|show]`, `crow-activity|crow-ctx|crow-state|crow-accounts|crow-forge-read` (bare, `bin/` or the engine path), `cdx status`, `grep rg ls find cat head tail wc jq date cd pwd`, `journalctl --user`, `systemctl --user status|is-active`, `git log|show|diff|status|branch` (`-C dir`, `--no-pager`). Env prefixes `HOME=/...`, `CROW_ACCOUNT=<name>`, `NO_COLOR`. Pieces joined by `|`, `&&`, `||`, `;` pass when each one passes; `2>&1` and `>/dev/null` are dropped. The guard answers `ask` for the write forms of allowed prefixes: `find -exec|-delete|-fprint`, `rg --pre`, `git branch NAME|-d|-D|-m`, `git -c`, `git diff --output`. Push, merge, MR and pipeline writes, API writes, mail, rm and infra never match and keep the Allow. Tests: `tests/test_crow_butler_guard.py`.
- Whose turn (item_421): on each turn core writes `owner`, `wrap` or `other` to `<conv dir>/turn` (`turn.owner()`: surface `""`, `nest` or `phone`, not a wrap) and the process env names it in `CROW_BUTLER_TURN`. On `other` (core notices, agent labels) `crow-butler-guard` answers `ask` for every call but a read, a core tool, a free verb or a notes write. On `wrap` (item_541) it does the same, except that Edit and Write pass on the open threads file and ask on any other note; a shell call that is not a plain read is refused, never asked, and the wrap prompt names Edit. On `owner` it only applies the write guard. Without the env (the supervisor) the guard keeps its old behaviour. The supervisor runs in bypass mode too (item_448): its deny rules come from `<engine>/share/risky-actions.json` (`riskyDeny`, a missing file stops it from starting) and `crow-supervisor-guard` denies the whole shared risky list. Each non-core tool call on an owner turn lands in `local/state/actions.jsonl` as `butler_order` with the owner message as `text`. Tests: `TestOwnerTurn`, `TestOwnerModeWritesTheTurnFile`, `TestHookAskOnOwnerTurnStillAsks`, `tests/test_crow_butler_guard.py`.
- The butler's launch env sets `CDX_HOME=<real home>/.cdx` (`butlerRealHomeEnv`), with `GLAB_CONFIG_DIR` and `GH_CONFIG_DIR`. Without it, `crow handoff` from the butler ran cdx under the profile HOME and found no accounts ("unknown to cdx"). `crow-accounts` and `crow_lib` cdx calls also pass `cdx_env()`.
- `POST /api/sessions` (core `session_new`) auto-picks with `crow term --on-busy allow`: a live session on an account never blocks a launch. With `--on-busy fail` every account with a live session was refused and core answered 502 (04/12 14:10).
- Still asked on the owner's turn: what the hub guard asks (commit, push, rebase, MR in a registered repo, /tmp worktrees), and merges are denied. Mail, Teams, Jira writes and int or prod infra rely on the persona and CLAUDE.md (explicit OK in chat first), as in a normal session. Never put `glab api` or `gh api` in an ask list: an ask rule overrides the guard's allow for GETs.
- Tests: `tests/test_crow_butler_guard.py` (each read and write) and `TestButlerSettingsWriteOnlyItsNotes` in `tools/crow-core`. The guard and the persona apply to a new butler process; the settings and the persona need a core rebuild and restart (step 5 above).

## Review actions (crow-review-run)
- One route per subcommand. An MR is `{repo, number}`: the registry remote and MR number of an `mrs` row.
- `GET /api/reviews?repo=<group/name>&number=<n>`: `crow-mrs show` (files, threads, findings, review run with mode, apply). Answers the script JSON as is.
- `POST /api/reviews/start` (body `{repo, number, mode?, branch?}`, mode `peer|self|threads`): `crow-review-run start`.
- `POST /api/reviews/decide` (body `{repo, number, finding, decision, note?}`, decision `accept|refuse|edit|chat|pending`): `crow-review-run decide`. edit and chat need a note (script check).
- `POST /api/reviews/apply` (body `{repo, number}`): `crow-review-run apply`.
- `POST /api/reviews/actions` (body `{repo, number}`): the pending push and post actions as the script JSON, each with its `hash`.
- `POST /api/reviews/act` (body `{repo, number, id, hash}`): `crow-review-run act --hash`. A missing hash is 400; a hash that no longer matches is the script's 409.
- Replies: reads answer the script JSON; writes answer the action log line with the script's last line as `message`. Errors carry the script's stderr text: 409 on exit 1 (refused), 502 otherwise. Writes are logged to `actions.jsonl` (`review_start`, `review_decide`, `review_apply`, `review_act`); reads are not.

## Sections
- Store sections: `inbox`, `missions`, `runs`.
- Script sections, the deck's own `bin/` JSON: `sessions` (crow-sessions), `dispatch` (crow-runs), `usage` (crow-usage), `today` (crow-today), `mrs` (crow-mrs), `checks` (crow-checks), `projects` (crow-registry), `accounts` (crow-accounts), plus `jobs` (systemd timers).
- A script section answers its last good body at once. Refresh runs in the background, one run per section, when the body is older than its TTL and someone read it in the last 2 min.
- A failed run keeps the data, adds `stale: true` and `error`, and keeps the old `updated_at`. Before the first good run the body is `data: []` with `stale`.

## Config (`serve:` in the crow config)
- `listen` (default `127.0.0.1:8787`), `socket`, `nest` (relative to the crow home), `owner_login`.
- `ttl`: refresh period per script section, e.g. `ttl: {mrs: 300s}`. Defaults: sessions 5s, dispatch 10s, accounts/jobs 30s, usage/today 60s, mrs 120s, checks/projects 300s.

## Nest against the live core
- `cd tools/nest && VITE_NEST_SOURCE=api npm run dev`: the dev server proxies `/api` to the unix socket. Plain `npm run dev` and tests use fixtures; production builds always read the API.
- After `npm run build` the core serves the new `dist/` at once; no restart.
- Test mission for a live check: `bin/crow mission new --kind research --project cr-0w --goal "..." --end-state "probe only"` lands `queued`; serve ticks 30s after start, then every `CROW_TICK_INTERVAL` (default 2m), and starts it. Then `bin/crow mission cancel <id> --reason ...`, remove `local/state/missions/<id>/` and run `tools/crow-core/crow-core rebuild` to drop it from the store.

## Phone on the tailnet
- Android Private DNS (a DoT host such as AdGuard) breaks DNS while Tailscale is on: apps lose the network and messages stop. Set Private DNS to Off or Automatic.
- Keep "Use Tailscale DNS" on in the phone app: public resolvers answer NXDOMAIN for the `*.ts.net` Nest name, so only MagicDNS reaches core.
- To keep a filtering resolver, set it as a global nameserver in the admin console (login.tailscale.com/admin/dns) with "Override local DNS" on.

## Fixtures
- `go test ./internal/api -update` in `tools/crow-core` rewrites `logics/specs/core_contract/fixtures/api/*.json`; `tests/test_core_contract.py` checks them against the record schemas.
- Action replies are `api/action-*.json` and `api/error-*.json`; their request bodies sit in `api/requests/`.
